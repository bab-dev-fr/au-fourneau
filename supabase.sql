-- Au fourneau : partage familial.
-- À coller une seule fois dans Supabase > SQL Editor, puis « Run ».
-- Chaque téléphone se connecte anonymement ; on rejoint un foyer avec son code d'invitation.

create table public.foyers (
  id      uuid primary key default gen_random_uuid(),
  code    text unique not null,
  cree_le timestamptz not null default now()
);

create table public.membres (
  foyer_id uuid not null references public.foyers on delete cascade,
  user_id  uuid not null references auth.users on delete cascade,
  primary key (foyer_id, user_id)
);

-- Un élément = un produit du stock, une personne, le menu, la liste cochée…
create table public.elements (
  foyer_id uuid not null references public.foyers on delete cascade,
  cle      text not null,
  donnees  jsonb,
  supprime boolean not null default false,
  maj      timestamptz not null default now(),
  auteur   uuid default auth.uid(),
  primary key (foyer_id, cle)
);
create index elements_maj on public.elements (foyer_id, maj);

-- L'heure de modification est toujours celle du serveur.
create function public.horodater() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.maj := clock_timestamp();
  new.auteur := auth.uid();
  return new;
end $$;
create trigger elements_horodatage before insert or update on public.elements
  for each row execute function public.horodater();
-- Sécurité : on ne voit et ne modifie que les données de son foyer.
create function public.est_membre(f uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.membres where foyer_id = f and user_id = auth.uid())
$$;

-- Accès par l'API : uniquement pour les téléphones connectés, et toujours filtré par les règles ci-dessous.
revoke all on public.foyers, public.membres, public.elements from anon, authenticated;
grant select                 on public.foyers   to authenticated;
grant select                 on public.membres  to authenticated;
grant select, insert, update on public.elements to authenticated;

alter table public.foyers   enable row level security;
alter table public.membres  enable row level security;
alter table public.elements enable row level security;

create policy "voir son foyer"    on public.foyers   for select to authenticated using (public.est_membre(id));
create policy "voir les membres"  on public.membres  for select to authenticated using (public.est_membre(foyer_id));
create policy "lire les éléments" on public.elements for select to authenticated using (public.est_membre(foyer_id));
create policy "ajouter"           on public.elements for insert to authenticated with check (public.est_membre(foyer_id));
create policy "modifier"          on public.elements for update to authenticated
  using (public.est_membre(foyer_id)) with check (public.est_membre(foyer_id));

-- Créer un foyer : renvoie son identifiant et son code d'invitation.
create function public.creer_foyer() returns table (id uuid, code text)
language plpgsql security definer set search_path = '' as $$
declare f uuid; c text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  c := upper(substr(md5(gen_random_uuid()::text), 1, 12));
  insert into public.foyers (code) values (c) returning foyers.id into f;
  insert into public.membres (foyer_id, user_id) values (f, auth.uid());
  return query select f, c;
end $$;

-- Rejoindre un foyer avec son code.
create function public.rejoindre_foyer(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare f uuid;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  select foyers.id into f from public.foyers
    where foyers.code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'));
  if f is null then raise exception 'Code de foyer inconnu'; end if;
  insert into public.membres (foyer_id, user_id) values (f, auth.uid()) on conflict do nothing;
  return f;
end $$;

-- Quitter un foyer (sur cet appareil).
create function public.quitter_foyer(f uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.membres where foyer_id = f and user_id = auth.uid()
$$;

revoke execute on function public.creer_foyer(), public.rejoindre_foyer(text), public.quitter_foyer(uuid), public.est_membre(uuid) from public, anon;
grant  execute on function public.creer_foyer(), public.rejoindre_foyer(text), public.quitter_foyer(uuid), public.est_membre(uuid) to authenticated;

-- Mises à jour en direct sur les autres téléphones.
alter publication supabase_realtime add table public.elements;
