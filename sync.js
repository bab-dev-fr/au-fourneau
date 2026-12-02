// Partage familial : synchronise les données du foyer entre les téléphones via Supabase.
// Chaque élément (produit du stock, personne, menu…) est synchronisé séparément :
// deux personnes qui modifient des choses différentes en même temps ne s'écrasent pas.
import { SUPABASE_URL, SUPABASE_CLE } from './config.js';

const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/+esm';
const ETAT = 'au-fourneau-sync';

export const syncDisponible = () => Boolean(SUPABASE_URL && SUPABASE_CLE);

/**
 * lireLocal() → { cle: données } de tout ce qui doit être partagé
 * appliquer([{ cle, donnees|null }]) → applique des changements venus des autres téléphones
 * surEtat(texte) → informe l'interface (connecté, hors ligne…)
 * connue(cle) → vrai si cette version de l'appli sait gérer ce type d'élément
 * version → change quand l'appli apprend un nouveau type d'élément
 *
 * Un élément d'un type inconnu (créé par une version plus récente) est ignoré :
 * jamais supprimé ni retenu, pour qu'une ancienne version ne l'efface pas chez tout le monde.
 */
export function creerSync({ lireLocal, appliquer, surEtat, connue = () => true, version = '' }) {
  let sb = null, canal = null, minuteur = null, enCours = false, aRefaire = false;
  let etat = chargerEtat();

  function chargerEtat() {
    try { return JSON.parse(localStorage.getItem(ETAT)) || { foyer: null, instantane: {}, depuis: null }; }
    catch { return { foyer: null, instantane: {}, depuis: null }; }
  }
  const sauverEtat = () => { try { localStorage.setItem(ETAT, JSON.stringify(etat)); } catch { /* plein */ } };
  // Nouvelle version qui connaît de nouveaux types : on relit tout le foyer pour les récupérer.
  if (etat.foyer && etat.version !== version) { etat.depuis = null; etat.version = version; sauverEtat(); }

  async function client() {
    if (!sb) {
      const { createClient } = await import(LIB);
      sb = createClient(SUPABASE_URL, SUPABASE_CLE, { auth: { persistSession: true, storageKey: 'au-fourneau-auth' } });
    }
    const { data } = await sb.auth.getSession();
    if (!data.session) {
      const { error } = await sb.auth.signInAnonymously();
      if (error) throw new Error('Connexion impossible : ' + error.message);
    }
    return sb;
  }

  // Envoie ce qui a changé localement depuis la dernière synchro.
  async function pousser() {
    const local = lireLocal(), lignes = [], nouveaux = {};
    for (const [cle, d] of Object.entries(local)) {
      const json = JSON.stringify(d);
      if (etat.instantane[cle] !== json) { lignes.push({ foyer_id: etat.foyer.id, cle, donnees: d, supprime: false }); nouveaux[cle] = json; }
    }
    for (const cle of Object.keys(etat.instantane)) {
      if (!(cle in local) && connue(cle)) { lignes.push({ foyer_id: etat.foyer.id, cle, donnees: null, supprime: true }); nouveaux[cle] = null; }
    }
    for (let i = 0; i < lignes.length; i += 200) {
      const { error } = await sb.from('elements').upsert(lignes.slice(i, i + 200));
      if (error) throw error;
    }
    for (const [cle, json] of Object.entries(nouveaux)) {
      if (json === null) delete etat.instantane[cle]; else etat.instantane[cle] = json;
    }
    sauverEtat();
  }

  // Applique les lignes venues du serveur, sans écraser une modification locale pas encore envoyée.
  function recevoir(lignes, forcer = false) {
    const local = lireLocal(), changements = [];
    for (const l of lignes) {
      if (!etat.depuis || l.maj > etat.depuis) etat.depuis = l.maj;
      if (!connue(l.cle)) continue;
      const enAttente = (local[l.cle] === undefined ? undefined : JSON.stringify(local[l.cle])) !== etat.instantane[l.cle];
      if (enAttente && !forcer) continue;
      if (l.supprime) { delete etat.instantane[l.cle]; if (l.cle in local) changements.push({ cle: l.cle, donnees: null }); }
      else {
        const json = JSON.stringify(l.donnees);
        if (etat.instantane[l.cle] !== json || JSON.stringify(local[l.cle]) !== json) changements.push({ cle: l.cle, donnees: l.donnees });
        etat.instantane[l.cle] = json;
      }
    }
    sauverEtat();
    if (changements.length) appliquer(changements);
  }

  async function tirer(forcer = false) {
    let requete = sb.from('elements').select('cle,donnees,supprime,maj').eq('foyer_id', etat.foyer.id).order('maj').limit(1000);
    if (etat.depuis) requete = requete.gt('maj', etat.depuis);
    const { data, error } = await requete;
    if (error) throw error;
    recevoir(data, forcer);
    if (data.length === 1000) await tirer(forcer);
  }

  async function synchroniser() {
    if (!etat.foyer) return;
    if (enCours) { aRefaire = true; return; }
    enCours = true;
    try {
      await client();
      if (etat.nouveauMembre) {
        // Après avoir rejoint un foyer : on récupère tout avant d'envoyer quoi que ce soit.
        await tirer(true);
        delete etat.nouveauMembre; sauverEtat();
      }
      await pousser();
      await tirer();
      ecouter();
      surEtat?.(navigator.onLine ? 'ok' : 'hors-ligne');
    } catch (e) {
      surEtat?.(navigator.onLine ? 'erreur' : 'hors-ligne', e);
    } finally {
      enCours = false;
      if (aRefaire) { aRefaire = false; synchroniser(); }
    }
  }

  function ecouter() {
    if (canal || !etat.foyer) return;
    canal = sb.channel('foyer-' + etat.foyer.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'elements', filter: 'foyer_id=eq.' + etat.foyer.id },
        p => { if (p.new?.cle) recevoir([p.new]); })
      .subscribe(statut => { if (statut === 'CHANNEL_ERROR' || statut === 'TIMED_OUT') { arreterEcoute(); } });
  }
  function arreterEcoute() { if (canal) { sb.removeChannel(canal); canal = null; } }

  addEventListener('online', () => synchroniser());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') synchroniser(); });

  return {
    foyer: () => etat.foyer,
    /** À appeler après chaque modification locale. */
    signaler() {
      if (!etat.foyer) return;
      clearTimeout(minuteur);
      minuteur = setTimeout(synchroniser, 600);
    },
    demarrer: () => synchroniser(),
    async creer() {
      await client();
      const { data, error } = await sb.rpc('creer_foyer');
      if (error) throw error;
      const f = Array.isArray(data) ? data[0] : data;
      etat = { foyer: { id: f.id, code: f.code }, instantane: {}, depuis: null, version };
      sauverEtat();
      await synchroniser();
      return etat.foyer;
    },
    /** avantSynchro() est appelé une fois le code accepté, juste avant la première récupération. */
    async rejoindre(code, avantSynchro) {
      await client();
      const { data, error } = await sb.rpc('rejoindre_foyer', { p_code: code });
      if (error) throw new Error(/inconnu/i.test(error.message) ? 'Ce code de foyer n\'existe pas.' : error.message);
      const { data: f } = await sb.from('foyers').select('id,code').eq('id', data).single();
      arreterEcoute();
      etat = { foyer: { id: data, code: f?.code || code }, instantane: {}, depuis: null, nouveauMembre: true, version };
      sauverEtat();
      avantSynchro?.();
      await synchroniser();
      return etat.foyer;
    },
    async quitter() {
      if (!etat.foyer) return;
      try { await client(); await sb.rpc('quitter_foyer', { f: etat.foyer.id }); } catch { /* hors ligne : on quitte localement */ }
      arreterEcoute();
      etat = { foyer: null, instantane: {}, depuis: null };
      sauverEtat();
    },
  };
}
