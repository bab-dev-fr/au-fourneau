// Lecture de codes-barres : détecteur natif du navigateur si disponible, sinon ZXing.
const ZXING = 'https://unpkg.com/@zxing/browser@0.2.1/umd/zxing-browser.min.js';
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

async function detecteurNatif() {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const ok = await BarcodeDetector.getSupportedFormats();
    if (!FORMATS.some(f => ok.includes(f))) return null;
    return new BarcodeDetector({ formats: FORMATS.filter(f => ok.includes(f)) });
  } catch { return null; }
}

let zxingPromise;
function chargerZXing() {
  zxingPromise ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = ZXING; s.onload = () => resolve(window.ZXingBrowser); s.onerror = reject;
    document.head.appendChild(s);
  });
  return zxingPromise;
}

/** Démarre la caméra et appelle onCode(code) au premier code lu. Renvoie une fonction d'arrêt. */
export async function ouvrirScanner(video, onCode) {
  const det = await detecteurNatif();
  if (det) {
    const flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    video.srcObject = flux;
    await video.play();
    let actif = true;
    const arreter = () => { actif = false; flux.getTracks().forEach(t => t.stop()); };
    (async function boucle() {
      while (actif) {
        try {
          const codes = await det.detect(video);
          if (codes.length && actif) { arreter(); navigator.vibrate?.(80); onCode(codes[0].rawValue); return; }
        } catch { /* image pas prête */ }
        await new Promise(r => setTimeout(r, 200));
      }
    })();
    return arreter;
  }
  const Z = await chargerZXing();
  const lecteur = new Z.BrowserMultiFormatReader();
  let fini = false;
  const controles = await lecteur.decodeFromConstraints({ video: { facingMode: 'environment' } }, video, (res, _err, ctrl) => {
    if (res && !fini) { fini = true; ctrl.stop(); navigator.vibrate?.(80); onCode(res.getText()); }
  });
  return () => { fini = true; controles.stop(); };
}

/** Lit un code-barres sur une photo (fonctionne aussi sans https). */
export async function lireImage(fichier) {
  const det = await detecteurNatif();
  if (det) {
    const img = await createImageBitmap(fichier);
    const codes = await det.detect(img);
    if (codes.length) return codes[0].rawValue;
  }
  const Z = await chargerZXing();
  const url = URL.createObjectURL(fichier);
  try { return (await new Z.BrowserMultiFormatReader().decodeFromImageUrl(url)).getText(); }
  finally { URL.revokeObjectURL(url); }
}

/** Cherche le produit dans Open Food Facts (base libre et gratuite). */
export async function produitOFF(code) {
  const champs = 'product_name,product_name_fr,generic_name_fr,brands,quantity,categories_tags';
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${champs}`);
  if (!r.ok) return null;
  const j = await r.json();
  if (j.status !== 1 || !j.product) return null;
  const p = j.product;
  return {
    nom: p.product_name_fr || p.product_name || p.generic_name_fr || '',
    marque: (p.brands || '').split(',')[0].trim(),
    quantite: p.quantity || '',
    categories: (p.categories_tags || []).map(c => c.replace(/^\w\w:/, '').replace(/-/g, ' ')).join(', '),
  };
}
