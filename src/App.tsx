import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  ArrowRight, CalendarDays, Check, ChevronLeft, ChevronRight, CircleHelp, Cloud, Copy,
  Home, LogOut, Moon, Plus, RotateCw, Settings2, ShoppingBasket, Sun, Trash2, UserRound,
  Users, WifiOff, X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { createHousehold, joinHousehold } from './services/household';
import { loadHouseholdData } from './services/householdData';
import type { HouseholdData, Meal, MealGuest, Member, Page, Presence, PresenceStatus, ShoppingItem } from './types';

const localDate = (date: Date) => String(date.getFullYear()) + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
const today = () => localDate(new Date());
const parseDate = (date: string) => new Date(date + 'T12:00:00');
const mealLabel = (meal: Meal) => meal === 'lunch' ? 'Midi' : 'Ce soir';
const mealIcon = (meal: Meal) => meal === 'lunch' ? <Sun size={18} /> : <Moon size={18} />;
const dateLabel = (date: string, options?: Intl.DateTimeFormatOptions) => parseDate(date).toLocaleDateString('fr-FR', options || { weekday: 'long', day: 'numeric', month: 'long' });
const presenceFor = (rows: Presence[], memberId: string, date: string, meal: Meal) => rows.find((row) => row.member_id === memberId && row.meal_date === date && row.meal === meal)?.status;
const guestsFor = (rows: MealGuest[], date: string, meal: Meal) => rows.filter((guest) => guest.meal_date === date && guest.meal === meal);
const attending = (members: Member[], rows: Presence[], date: string, meal: Meal) => members.filter((member) => presenceFor(rows, member.id, date, meal) === 'present');
const colors = ['#78958b', '#d79d76', '#8798c4', '#b783a1', '#8d9a62', '#d07c73'];

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [data, setData] = useState<HouseholdData | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [page, setPage] = useState<Page>('home');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);

  useEffect(() => {
    if (!supabase) { setSessionLoading(false); return; }
    let active = true;
    supabase.auth.getSession().then(({ data: result }) => {
      if (active) { setSession(result.session); setSessionLoading(false); }
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setSessionLoading(false);
    });
    return () => { active = false; authListener.subscription.unsubscribe(); };
  }, []);

  const refresh = useCallback(async () => {
    if (!session?.user.id) { setData(null); return; }
    setDataLoading(true);
    try { setData(await loadHouseholdData(session.user.id)); setError(''); }
    catch (err) { setError(readableError(err)); }
    finally { setDataLoading(false); }
  }, [session?.user.id]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (!data?.household.id || !supabase) return;
    const householdId = data.household.id;
    const channel = supabase.channel('household-' + householdId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meal_presence', filter: 'household_id=eq.' + householdId }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meal_guests', filter: 'household_id=eq.' + householdId }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items', filter: 'household_id=eq.' + householdId }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members', filter: 'household_id=eq.' + householdId }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'households', filter: 'id=eq.' + householdId }, () => { void refresh(); })
      .subscribe((status) => {
        const connected = status === 'SUBSCRIBED';
        setLive(connected);
        if (connected) void refresh();
      });
    return () => { setLive(false); void supabase?.removeChannel(channel); };
  }, [data?.household.id, refresh]);

  useEffect(() => {
    if (!error && !notice) return;
    const timer = window.setTimeout(() => { setError(''); setNotice(''); }, 4200);
    return () => window.clearTimeout(timer);
  }, [error, notice]);

  const run = async (operation: () => Promise<unknown>, success?: string) => {
    if (!online) { setError('Pas de connexion Internet. Rien n’a été enregistré.'); return false; }
    try { await operation(); await refresh(); if (success) setNotice(success); return true; }
    catch (err) { setError(readableError(err)); return false; }
  };

  if (!isSupabaseConfigured) return <SetupScreen />;
  if (sessionLoading || (session && dataLoading && !data)) return <LoadingScreen />;
  if (!data) return <>
    <Onboarding
      onCreated={async (firstName, householdName) => {
        try {
          await createHousehold(firstName, householdName);
          const { data: result } = await supabase!.auth.getSession();
          setSession(result.session);
          if (result.session) setData(await loadHouseholdData(result.session.user.id));
        } catch (err) { setError(readableError(err)); }
      }}
      onJoined={async (firstName, code) => {
        try {
          await joinHousehold(firstName, code);
          const { data: result } = await supabase!.auth.getSession();
          setSession(result.session);
          if (result.session) setData(await loadHouseholdData(result.session.user.id));
        } catch (err) { setError(readableError(err)); }
      }}
      error={error}
    />
    {error && <Toast kind="error">{error}</Toast>}
  </>;

  const openMeal = (date: string, meal: Meal) => { setPage('planning'); setNotice(date + '|' + meal); };
  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={() => setPage('home')}><span className="brand-mark"><span /></span><span>Whos <b>Here</b></span></button>
      <div className="topbar-right">
        <div className={'sync-state ' + (online && live ? 'is-live' : '')}>{online ? (live ? <Cloud size={14} /> : <RotateCw size={13} />) : <WifiOff size={14} />}<span>{!online ? 'Hors ligne' : live ? 'À jour' : 'Connexion…'}</span></div>
        <button className="profile-button" aria-label={'Profil de ' + data.member.first_name} onClick={() => setPage('settings')}><Avatar member={data.member} small /></button>
      </div>
    </header>
    <main className="main-wrap">
      {page === 'home' && <HomePage data={data} onOpenMeal={openMeal} onSetPresence={(date, meal, status) => void run(() => setPresence(data, meal, date, status))} onGoShopping={() => setPage('shopping')} />}
      {page === 'planning' && <PlanningPage data={data} openRequest={notice.includes('|') ? notice : ''} clearRequest={() => setNotice('')} onSetPresence={(date, meal, status) => void run(() => setPresence(data, meal, date, status))} onAddGuest={(date, meal, name) => run(() => addGuest(data, date, meal, name), 'Invité ajouté au repas.')} onRemoveGuest={(guest) => run(() => removeGuest(guest.id), 'Invité retiré du repas.')} />}
      {page === 'shopping' && <ShoppingPage data={data} onSave={(item) => run(() => saveShoppingItem(data, item), item.id ? 'Article modifié.' : 'Article ajouté aux courses.')} onToggle={(item) => void run(() => toggleShopping(data, item), item.is_purchased ? 'Article remis dans la liste.' : 'Article coché comme acheté.')} onDelete={(item) => void run(() => deleteShoppingItem(item.id), 'Article supprimé.')} />}
      {page === 'settings' && <SettingsPage data={data} onSaveName={(name) => void run(() => updateHouseholdName(data, name), 'Nom du ménage mis à jour.')} onRotate={() => void run(rotateInviteCode, 'Nouveau code d’invitation créé.')} onChangeColor={(color) => void run(() => updateColor(data.member.id, color), 'Couleur du profil mise à jour.')} onChangeName={(name) => void run(() => updateMemberName(data.member.id, name), 'Prénom mis à jour.')} onLeave={async () => {
        const finalMember = data.members.length === 1;
        const message = finalMember
          ? 'Quitter ce ménage ? Comme vous êtes le dernier membre, le ménage et toutes ses données seront supprimés.'
          : 'Quitter ce ménage ? Vos présences et les invités que vous avez créés seront supprimés.';
        if (!window.confirm(message)) return;
        const left = await run(leaveHousehold, 'Vous avez quitté le ménage.');
        if (left) await supabase?.auth.signOut();
      }} />}
    </main>
    <nav className="bottom-nav" aria-label="Navigation principale">
      <NavButton page="home" current={page} setPage={setPage} icon={<Home size={20} />} label="Accueil" />
      <NavButton page="planning" current={page} setPage={setPage} icon={<CalendarDays size={20} />} label="Planning" />
      <NavButton page="shopping" current={page} setPage={setPage} icon={<ShoppingBasket size={20} />} label="Courses" />
      <NavButton page="settings" current={page} setPage={setPage} icon={<Settings2 size={20} />} label="Réglages" />
    </nav>
    {(error || (notice && !notice.includes('|'))) && <Toast kind={error ? 'error' : 'success'}>{error || notice}</Toast>}
    {!online && <div className="offline-banner"><WifiOff size={15} /> Hors ligne — les actions ne seront pas enregistrées.</div>}
  </div>;
}

function NavButton({ page, current, setPage, icon, label }: { page: Page; current: Page; setPage: (page: Page) => void; icon: ReactNode; label: string }) {
  return <button className={'nav-item ' + (current === page ? 'active' : '')} onClick={() => setPage(page)} aria-current={current === page ? 'page' : undefined}>{icon}<span>{label}</span></button>;
}

function HomePage({ data, onOpenMeal, onSetPresence, onGoShopping }: { data: HouseholdData; onOpenMeal: (date: string, meal: Meal) => void; onSetPresence: (date: string, meal: Meal, status: PresenceStatus | null) => void; onGoShopping: () => void }) {
  const date = today();
  const next = Array.from({ length: 3 }, (_, index) => { const future = new Date(); future.setDate(future.getDate() + index + 1); return localDate(future); });
  return <>
    <div className="welcome-row"><div><p className="eyebrow">{dateLabel(date)}</p><h1>Bonjour, {data.member.first_name}<span className="wave">.</span></h1><p className="muted">La maison se prépare pour la journée.</p></div><div className="house-pill"><span className="house-dot" />{data.household.name}</div></div>
    <section className="meal-grid" aria-label="Repas d’aujourd’hui">
      {(['lunch', 'dinner'] as Meal[]).map((meal) => {
        const people = attending(data.members, data.presence, date, meal);
        const guests = guestsFor(data.guests, date, meal);
        const myStatus = presenceFor(data.presence, data.member.id, date, meal);
        const noReply = data.members.filter((person) => !presenceFor(data.presence, person.id, date, meal)).length;
        return <article key={meal} className={'meal-card ' + meal}>
          <div className="meal-card-top"><span className="meal-icon">{mealIcon(meal)}</span><span className="meal-time">{meal === 'lunch' ? '12:30' : '19:00'}</span><button className="icon-button meal-more" aria-label="Voir les détails" onClick={() => onOpenMeal(date, meal)}>···</button></div>
          <button className="meal-title-button" onClick={() => onOpenMeal(date, meal)}><span className="meal-name">{mealLabel(meal)}</span><ChevronRight size={19} /></button>
          <p className="meal-count"><strong>{people.length + guests.length}</strong> personne{people.length + guests.length === 1 ? '' : 's'} attendue{people.length + guests.length === 1 ? '' : 's'}</p>
          <div className="avatar-stack">{people.slice(0, 5).map((member) => <Avatar key={member.id} member={member} small />)}{guests.slice(0, 3).map((guest) => <span key={guest.id} className="guest-avatar">+{guest.name.slice(0, 1).toUpperCase()}</span>)}{people.length + guests.length === 0 && <span className="empty-note">Personne pour l’instant</span>}</div>
          <p className="meal-subline">{noReply === 0 ? 'Tout le monde a répondu' : noReply + ' réponse' + (noReply > 1 ? 's' : '') + ' en attente'}</p>
          <div className="presence-actions"><button className={'presence-choice ' + (myStatus === 'present' ? 'selected yes' : '')} onClick={() => onSetPresence(date, meal, myStatus === 'present' ? null : 'present')} aria-pressed={myStatus === 'present'}><Check size={15} /> Présent</button><button className={'presence-choice ' + (myStatus === 'absent' ? 'selected no' : '')} onClick={() => onSetPresence(date, meal, myStatus === 'absent' ? null : 'absent')} aria-pressed={myStatus === 'absent'}><X size={15} /> Absent</button>{myStatus && <button className="presence-clear" onClick={() => onSetPresence(date, meal, null)}>Effacer</button>}</div>
        </article>;
      })}
    </section>
    <section className="home-lower">
      <div className="section-heading"><div><p className="eyebrow">À venir</p><h2>Les prochains repas</h2></div><button className="text-link" onClick={() => onOpenMeal(next[0], 'lunch')}>Tout voir <ArrowRight size={15} /></button></div>
      <div className="upcoming-list">{next.map((date) => {
        const counts = (['lunch', 'dinner'] as Meal[]).map((meal) => attending(data.members, data.presence, date, meal).length + guestsFor(data.guests, date, meal).length);
        const d = parseDate(date);
        return <button className="upcoming-row" key={date} onClick={() => onOpenMeal(date, 'lunch')}><span className="upcoming-date"><b>{String(d.getDate()).padStart(2, '0')}</b><small>{d.toLocaleDateString('fr-FR', { weekday: 'short' })}</small></span><span className="upcoming-name">{dateLabel(date)}</span><span className="upcoming-count">{counts[0]} midi <i /> {counts[1]} soir</span><ChevronRight size={17} /></button>;
      })}</div>
      <button className="shopping-teaser" onClick={onGoShopping}><span className="teaser-icon"><ShoppingBasket size={20} /></span><span><b>Un petit tour aux courses ?</b><small>{data.items.filter((item) => !item.is_purchased).length} article(s) à prendre</small></span><ArrowRight size={18} /></button>
    </section>
  </>;
}

function PlanningPage({ data, openRequest, clearRequest, onSetPresence, onAddGuest, onRemoveGuest }: {
  data: HouseholdData; openRequest: string; clearRequest: () => void; onSetPresence: (date: string, meal: Meal, status: PresenceStatus | null) => void;
  onAddGuest: (date: string, meal: Meal, name: string) => Promise<unknown>; onRemoveGuest: (guest: MealGuest) => Promise<unknown>;
}) {
  const [selectedDate, setSelectedDate] = useState(today());
  const [mode, setMode] = useState<'week' | 'month'>('week');
  const [dialogMeal, setDialogMeal] = useState<Meal | null>(null);
  const [guestName, setGuestName] = useState('');
  const [addingGuest, setAddingGuest] = useState(false);
  const selected = parseDate(selectedDate);
  useEffect(() => {
    if (!openRequest) return;
    const parts = openRequest.split('|');
    if (parts[0] && (parts[1] === 'lunch' || parts[1] === 'dinner')) { setSelectedDate(parts[0]); setDialogMeal(parts[1]); clearRequest(); }
  }, [openRequest, clearRequest]);
  const days = useMemo(() => {
    const first = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate());
    first.setDate(first.getDate() - ((first.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, index) => { const day = new Date(first); day.setDate(day.getDate() + index); return localDate(day); });
  }, [selectedDate]);
  const monthDays = useMemo(() => {
    const first = new Date(selected.getFullYear(), selected.getMonth(), 1);
    const start = new Date(first); start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, index) => { const day = new Date(start); day.setDate(start.getDate() + index); return localDate(day); });
  }, [selectedDate]);
  const shift = (direction: number) => {
    const value = new Date(selected);
    if (mode === 'week') value.setDate(value.getDate() + direction * 7); else value.setMonth(value.getMonth() + direction);
    setSelectedDate(localDate(value));
  };
  const submitGuest = async (event: FormEvent) => {
    event.preventDefault();
    if (!dialogMeal || !guestName.trim()) return;
    setAddingGuest(true);
    const saved = await onAddGuest(selectedDate, dialogMeal, guestName.trim());
    if (saved !== false) setGuestName('');
    setAddingGuest(false);
  };
  return <>
    <div className="page-head"><div><p className="eyebrow">Les repas de la maison</p><h1>Planning</h1><p className="muted">Les repas sans réponse restent à confirmer.</p></div><div className="view-switch"><button className={mode === 'week' ? 'active' : ''} onClick={() => setMode('week')}>Semaine</button><button className={mode === 'month' ? 'active' : ''} onClick={() => setMode('month')}>Mois</button></div></div>
    <div className="calendar-toolbar"><div className="calendar-month">{selected.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</div><button className="today-button" onClick={() => setSelectedDate(today())}>Aujourd’hui</button><div className="calendar-arrows"><button aria-label="Période précédente" onClick={() => shift(-1)}><ChevronLeft size={18} /></button><button aria-label="Période suivante" onClick={() => shift(1)}><ChevronRight size={18} /></button></div></div>
    {mode === 'week' ? <div className="week-strip">{days.map((date) => { const day = parseDate(date); const total = (['lunch', 'dinner'] as Meal[]).reduce((sum, meal) => sum + attending(data.members, data.presence, date, meal).length + guestsFor(data.guests, date, meal).length, 0); return <button key={date} className={'day-chip ' + (date === selectedDate ? 'selected ' : '') + (date === today() ? 'is-today' : '')} onClick={() => setSelectedDate(date)}><span>{day.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')}</span><b>{day.getDate()}</b><small>{total > 0 ? total + ' pers.' : '—'}</small></button>; })}</div> :
      <div className="month-grid">{['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map((day) => <span className="month-weekday" key={day}>{day}</span>)}{monthDays.map((date) => { const day = parseDate(date); const total = (['lunch', 'dinner'] as Meal[]).reduce((sum, meal) => sum + attending(data.members, data.presence, date, meal).length + guestsFor(data.guests, date, meal).length, 0); return <button key={date} className={'month-day ' + (day.getMonth() !== selected.getMonth() ? 'muted-day ' : '') + (date === selectedDate ? 'selected ' : '') + (date === today() ? 'is-today' : '')} onClick={() => setSelectedDate(date)}><b>{day.getDate()}</b><span>{total || ''}</span></button>; })}</div>}
    <div className="selected-day-heading"><div><p className="eyebrow">Repas du jour</p><h2>{dateLabel(selectedDate)}</h2></div><span className="member-total"><Users size={15} /> {data.members.length} membres</span></div>
    <div className="planning-meals">{(['lunch', 'dinner'] as Meal[]).map((meal) => { const guests = guestsFor(data.guests, selectedDate, meal); const people = attending(data.members, data.presence, selectedDate, meal); const count = people.length + guests.length; return <button key={meal} className={'planning-meal ' + meal} onClick={() => setDialogMeal(meal)}><span className="meal-icon">{mealIcon(meal)}</span><span className="planning-meal-copy"><b>{mealLabel(meal)}</b><small>{meal === 'lunch' ? '12:30' : '19:00'} · {count} personne{count === 1 ? '' : 's'} attendue{count === 1 ? '' : 's'}</small></span><span className="planning-avatars">{people.slice(0, 3).map((member) => <Avatar member={member} small key={member.id} />)}{guests.slice(0, 2).map((guest) => <span className="guest-avatar tiny" key={guest.id}>+</span>)}</span><ChevronRight size={19} /></button>; })}</div>
    {dialogMeal && <Modal title={mealLabel(dialogMeal) + ' · ' + dateLabel(selectedDate, { day: 'numeric', month: 'long' })} subtitle="Détail des présences et invités" onClose={() => setDialogMeal(null)}>
      <MealDetail data={data} date={selectedDate} meal={dialogMeal} onSetPresence={onSetPresence} />
      <div className="guest-section"><div className="subsection-head"><h3>Invités <span>{guestsFor(data.guests, selectedDate, dialogMeal).length}</span></h3></div>
        {guestsFor(data.guests, selectedDate, dialogMeal).length === 0 ? <p className="empty-inline">Aucun invité prévu pour le moment.</p> : guestsFor(data.guests, selectedDate, dialogMeal).map((guest) => <div className="guest-row" key={guest.id}><span className="guest-avatar">+</span><span>{guest.name}</span><button className="icon-button danger" aria-label={'Supprimer ' + guest.name} onClick={() => void onRemoveGuest(guest)}><Trash2 size={16} /></button></div>)}
        <form className="guest-add-form" onSubmit={(event) => void submitGuest(event)}><input value={guestName} onChange={(event) => setGuestName(event.target.value)} placeholder="Prénom de l’invité" aria-label="Prénom de l’invité" maxLength={80} /><button type="submit" className="primary-button compact" disabled={!guestName.trim() || addingGuest}><Plus size={16} /> Ajouter</button></form>
      </div>
    </Modal>}
  </>;
}

function MealDetail({ data, date, meal, onSetPresence }: { data: HouseholdData; date: string; meal: Meal; onSetPresence: (date: string, meal: Meal, status: PresenceStatus | null) => void }) {
  const present = data.members.filter((person) => presenceFor(data.presence, person.id, date, meal) === 'present');
  const absent = data.members.filter((person) => presenceFor(data.presence, person.id, date, meal) === 'absent');
  const pending = data.members.filter((person) => !presenceFor(data.presence, person.id, date, meal));
  const count = present.length + guestsFor(data.guests, date, meal).length;
  return <>
    <div className="attendee-total"><span>{count}</span><div><b>personnes attendues</b><small>{present.length} membre{present.length === 1 ? '' : 's'} + {guestsFor(data.guests, date, meal).length} invité{guestsFor(data.guests, date, meal).length === 1 ? '' : 's'}</small></div><Users size={18} /></div>
    <div className="presence-groups">{[['Présents', present], ['Absents', absent], ['Sans réponse', pending]].map(([label, people]) => <div className="presence-group" key={label as string}><div className="presence-group-title">{label as string}<span>{(people as Member[]).length}</span></div>{(people as Member[]).length === 0 ? <small className="empty-inline">Personne pour le moment</small> : (people as Member[]).map((person) => { const own = person.id === data.member.id; const status = presenceFor(data.presence, person.id, date, meal); return <div className="member-row" key={person.id}><Avatar member={person} small /><span>{person.first_name}{own && <small className="you-label">Vous</small>}</span>{own ? <div className="own-status"><button className={status === 'present' ? 'on' : ''} aria-label="Me déclarer présent" onClick={() => onSetPresence(date, meal, status === 'present' ? null : 'present')}><Check size={14} /></button><button className={status === 'absent' ? 'on no' : ''} aria-label="Me déclarer absent" onClick={() => onSetPresence(date, meal, status === 'absent' ? null : 'absent')}><X size={14} /></button></div> : <StatusBadge status={status} />}</div>; })}</div>)}</div>
  </>;
}

function StatusBadge({ status }: { status?: PresenceStatus }) {
  return <span className={'status-badge ' + (status === 'present' ? 'yes' : status === 'absent' ? 'no' : '')}>{status === 'present' ? 'Présent' : status === 'absent' ? 'Absent' : 'À confirmer'}</span>;
}

function ShoppingPage({ data, onSave, onToggle, onDelete }: { data: HouseholdData; onSave: (item: { id?: string; name: string; quantity: string; category_id: number }) => Promise<unknown>; onToggle: (item: ShoppingItem) => void; onDelete: (item: ShoppingItem) => void }) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const [showBought, setShowBought] = useState(false);
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [categoryId, setCategoryId] = useState(9);
  const [saving, setSaving] = useState(false);
  const activeCount = data.items.filter((item) => !item.is_purchased).length;
  const boughtCount = data.items.length - activeCount;
  const openAdd = () => { setEditing(null); setName(''); setQuantity('1'); setCategoryId(9); setShowForm(true); };
  const openEdit = (item: ShoppingItem) => { setEditing(item); setName(item.name); setQuantity(item.quantity); setCategoryId(item.category_id || 9); setShowForm(true); };
  const submit = async (event: FormEvent) => { event.preventDefault(); if (!name.trim()) return; setSaving(true); const saved = await onSave({ id: editing?.id, name: name.trim(), quantity: quantity.trim() || '1', category_id: categoryId }); setSaving(false); if (saved !== false) setShowForm(false); };
  const visible = data.items.filter((item) => item.is_purchased === showBought && (item.name + ' ' + item.quantity).toLowerCase().includes(search.toLowerCase()));
  const groups = data.categories.map((category) => ({ category, items: visible.filter((item) => item.category_id === category.id) })).filter((group) => group.items.length);
  return <>
    <div className="page-head"><div><p className="eyebrow">À plusieurs, c’est plus simple</p><h1>Les courses</h1><p className="muted">{activeCount ? activeCount + ' article' + (activeCount > 1 ? 's' : '') + ' à prendre' : 'La liste est vide, profitez-en.'}</p></div><button className="primary-button add-shopping" onClick={openAdd}><Plus size={18} /> Ajouter</button></div>
    <div className="shopping-summary"><div className="summary-count"><span>{activeCount}</span><small>à acheter</small></div><div className="summary-progress"><div className="progress-label"><span>Liste de la maison</span><span>{data.items.length ? Math.round((boughtCount / data.items.length) * 100) : 0}%</span></div><div className="progress-track"><span style={{ width: (data.items.length ? boughtCount / data.items.length * 100 : 0) + '%' }} /></div><small>{boughtCount} article{boughtCount > 1 ? 's' : ''} déjà acheté{boughtCount > 1 ? 's' : ''}</small></div><span className="summary-basket"><ShoppingBasket size={24} /></span></div>
    <div className="shopping-controls"><div className="search-box"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Chercher un article" aria-label="Chercher un article" /></div><div className="view-switch"><button className={!showBought ? 'active' : ''} onClick={() => setShowBought(false)}>À acheter <span>{activeCount}</span></button><button className={showBought ? 'active' : ''} onClick={() => setShowBought(true)}>Achetés <span>{boughtCount}</span></button></div></div>
    <div className="shopping-list">{groups.length === 0 ? <div className="empty-state"><span className="empty-state-icon"><ShoppingBasket size={24} /></span><b>{showBought ? 'Rien dans les achats' : search ? 'Aucun article trouvé' : 'Rien à acheter'}</b><span>{showBought ? 'Les articles cochés apparaîtront ici.' : 'Ajoutez un produit pour commencer la liste.'}</span>{!showBought && <button className="text-link" onClick={openAdd}>Ajouter un article <ArrowRight size={15} /></button>}</div> : groups.map(({ category, items }) => <section className="shopping-category" key={category.id}><div className="category-heading"><h2>{category.name}</h2><span>{items.length}</span></div>{items.map((item) => <div className={'shopping-item ' + (item.is_purchased ? 'checked' : '')} key={item.id}><button className={'check-item ' + (item.is_purchased ? 'checked' : '')} onClick={() => onToggle(item)} aria-label={item.is_purchased ? 'Remettre ' + item.name + ' à acheter' : 'Marquer ' + item.name + ' comme acheté'}>{item.is_purchased && <Check size={15} />}</button><button className="shopping-item-copy" onClick={() => openEdit(item)}><b>{item.name}</b><span>{item.quantity}</span></button><button className="icon-button danger" aria-label={'Supprimer ' + item.name} onClick={() => onDelete(item)}><Trash2 size={16} /></button></div>)}</section>)}</div>
    {showForm && <Modal title={editing ? 'Modifier l’article' : 'Ajouter aux courses'} subtitle="Tout le ménage retrouvera cette liste." onClose={() => setShowForm(false)}><form className="form-stack" onSubmit={(event) => void submit(event)}><label>Produit<input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex. tomates" maxLength={120} required /></label><div className="form-two"><label>Quantité<input value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="1 kg, 2 pièces…" maxLength={40} /></label><label>Catégorie<select value={categoryId} onChange={(event) => setCategoryId(Number(event.target.value))}>{data.categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select></label></div><button type="submit" className="primary-button full-width" disabled={saving || !name.trim()}>{saving ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Ajouter à la liste'}</button></form></Modal>}
  </>;
}

function SettingsPage({ data, onSaveName, onRotate, onChangeColor, onChangeName, onLeave }: { data: HouseholdData; onSaveName: (name: string) => void; onRotate: () => void; onChangeColor: (color: string) => void; onChangeName: (name: string) => void; onLeave: () => void }) {
  const [houseName, setHouseName] = useState(data.household.name);
  const [firstName, setFirstName] = useState(data.member.first_name);
  const owner = data.household.created_by === data.member.id;
  const copyCode = async () => { try { await navigator.clipboard.writeText(data.household.invite_code); } catch { window.prompt('Copiez le code du ménage', data.household.invite_code); } };
  return <>
    <div className="page-head"><div><p className="eyebrow">Les personnes et la maison</p><h1>Réglages</h1><p className="muted">Quelques détails pour que tout le monde s’y retrouve.</p></div></div>
    <div className="settings-grid">
      <section className="settings-card"><div className="settings-card-head"><span className="settings-icon green"><Home size={19} /></span><div><h2>Votre ménage</h2><p>Les informations partagées avec vos proches.</p></div></div>
        <label className="settings-label">Nom de la maison<div className="inline-edit"><input value={houseName} onChange={(event) => setHouseName(event.target.value)} maxLength={80} /><button className="text-link" onClick={() => onSaveName(houseName.trim())} disabled={!houseName.trim() || houseName === data.household.name}>Enregistrer</button></div></label>
        <div className="invite-block"><div><span className="eyebrow">Code d’invitation</span><b className="invite-code">{data.household.invite_code}</b><small>À partager avec les personnes de la maison.</small></div><button className="copy-button" onClick={() => void copyCode()} aria-label="Copier le code"><Copy size={17} /></button></div>
        {owner && <button className="text-link rotate-link" onClick={onRotate}><RotateCw size={15} /> Générer un nouveau code</button>}
      </section>
      <section className="settings-card"><div className="settings-card-head"><span className="settings-icon peach"><Users size={19} /></span><div><h2>Les membres</h2><p>{data.members.length} personne{data.members.length > 1 ? 's' : ''} dans la maison</p></div></div><div className="members-list">{data.members.map((member) => <div className="settings-member" key={member.id}><Avatar member={member} /><div><b>{member.first_name}{member.id === data.member.id ? ' (vous)' : ''}</b><small>{member.id === data.household.created_by ? 'A créé ce ménage' : 'Membre'}</small></div>{member.id === data.household.created_by && <span className="owner-badge">Admin</span>}</div>)}</div></section>
      <section className="settings-card"><div className="settings-card-head"><span className="settings-icon blue"><UserRound size={19} /></span><div><h2>Votre profil</h2><p>Personnalisez votre présence dans l’app.</p></div></div>
        <label className="settings-label">Votre prénom<input value={firstName} onChange={(event) => setFirstName(event.target.value)} maxLength={40} onBlur={() => { if (firstName.trim() && firstName.trim() !== data.member.first_name) onChangeName(firstName.trim()); }} /></label>
        <div className="settings-label">Votre couleur<div className="color-picker">{colors.map((color) => <button key={color} style={{ background: color }} className={data.member.color === color ? 'selected' : ''} aria-label={'Choisir la couleur ' + color} aria-pressed={data.member.color === color} onClick={() => onChangeColor(color)} />)}</div></div>
      </section>
      <section className="settings-card"><div className="settings-card-head"><span className="settings-icon lilac"><CircleHelp size={19} /></span><div><h2>À propos</h2><p>Une maison bien organisée, sans prise de tête.</p></div></div><div className="about-line"><span>Synchronisation</span><span className="about-value"><span className="house-dot" /> En direct</span></div><div className="about-line"><span>Version</span><span className="about-value">Whos Here · 1.0</span></div></section>
    </div>
    <button className="leave-button" onClick={onLeave}><LogOut size={17} /> Quitter ce ménage</button>
  </>;
}

function Onboarding({ onCreated, onJoined, error }: { onCreated: (firstName: string, householdName: string) => Promise<void>; onJoined: (firstName: string, code: string) => Promise<void>; error: string }) {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [firstName, setFirstName] = useState('');
  const [householdName, setHouseholdName] = useState('');
  const [code, setCode] = useState('');
  const [working, setWorking] = useState(false);
  const submit = async (event: FormEvent) => { event.preventDefault(); setWorking(true); if (mode === 'create') await onCreated(firstName, householdName); else await onJoined(firstName, code); setWorking(false); };
  return <div className="onboarding">
    <div className="onboarding-visual"><div className="brand brand-light"><span className="brand-mark"><span /></span><span>Whos <b>Here</b></span></div><div className="visual-copy"><span className="visual-kicker">FAIT POUR LA VIE ENSEMBLE</span><h1>La maison,<br />ça se vit à plusieurs.</h1><p>Un endroit simple pour savoir qui est là, prévoir les repas et faire les courses.</p></div><div className="visual-note"><span className="note-sun"><Sun size={18} /></span><span><b>À table ce soir ?</b><small>Tout le monde est au courant.</small></span><span className="note-avatars"><i /><i /><i /></span></div><div className="visual-decoration decor-one" /><div className="visual-decoration decor-two" /><small className="visual-footer">Une petite aide pour les grands quotidiens.</small></div>
    <div className="onboarding-panel"><div className="onboarding-mobile-brand"><div className="brand"><span className="brand-mark"><span /></span><span>Whos <b>Here</b></span></div></div><div className="onboarding-form-wrap"><span className="eyebrow">BIENVENUE CHEZ VOUS</span><h2>{mode === 'create' ? 'On ouvre la maison ?' : 'On vous attend !'}</h2><p className="muted">{mode === 'create' ? 'Créez un espace privé pour votre ménage.' : 'Rejoignez votre ménage avec le code reçu.'}</p>
      <div className="onboarding-tabs"><button className={mode === 'create' ? 'active' : ''} onClick={() => setMode('create')}>Créer un ménage</button><button className={mode === 'join' ? 'active' : ''} onClick={() => setMode('join')}>J’ai un code</button></div>
      <form className="form-stack" onSubmit={(event) => void submit(event)}><label>Votre prénom<input autoComplete="given-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} placeholder="Ex. Camille" maxLength={40} required /></label>{mode === 'create' ? <label>Nom de la maison <span className="optional">facultatif</span><input value={householdName} onChange={(event) => setHouseholdName(event.target.value)} placeholder="Ex. Chez nous" maxLength={80} /></label> : <label>Code d’invitation<input className="code-input" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="M618-726" maxLength={8} required /></label>}
        {error && <div className="form-error" role="alert">{error}</div>}<button className="primary-button full-width onboarding-submit" type="submit" disabled={working || !firstName.trim() || (mode === 'join' && code.trim().length < 8)}>{working ? 'Un instant…' : mode === 'create' ? 'Créer mon ménage' : 'Rejoindre le ménage'} <ArrowRight size={17} /></button></form>
      <div className="privacy-note"><span className="privacy-dot" /> Un espace privé, réservé à votre ménage.</div><small className="session-note">Votre session restera enregistrée sur cet appareil.</small></div><div className="onboarding-bottom">Un quotidien plus fluide, pour tout le monde.</div></div>
  </div>;
}

function SetupScreen() {
  return <div className="setup-screen"><div className="setup-card"><span className="brand-mark large"><span /></span><p className="eyebrow">VOTRE MAISON, AU MÊME ENDROIT</p><h1>Whos Here</h1><p>Le projet est prêt. Pour ouvrir votre espace privé, ajoutez les deux paramètres publics de votre projet Supabase au fichier <code>.env</code>, puis relancez l’application.</p><div className="setup-steps"><span><b>1</b> Créer un projet Supabase</span><span><b>2</b> Appliquer la migration SQL fournie</span><span><b>3</b> Ajouter URL et clé publique dans <code>.env</code></span></div><div className="setup-note"><CircleHelp size={17} /> La documentation explique chaque étape. Aucune donnée de démonstration ne sera affichée.</div></div></div>;
}
function LoadingScreen() { return <div className="loading-screen"><span className="brand-mark large"><span /></span><p>La maison ouvre ses portes…</p></div>; }
function Modal({ title, subtitle, children, onClose }: { title: string; subtitle?: string; children: ReactNode; onClose: () => void }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }} onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }} tabIndex={-1}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-head"><div><h2 id="modal-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button close-modal" onClick={onClose} aria-label="Fermer"><X size={19} /></button></div><div className="modal-content">{children}</div></section></div>;
}
function Avatar({ member, small = false }: { member: Member; small?: boolean }) { return <span className={'avatar ' + (small ? 'small' : '')} style={{ backgroundColor: member.color }} aria-label={member.first_name}>{member.first_name.slice(0, 1).toUpperCase()}</span>; }
function Toast({ children, kind }: { children: ReactNode; kind: 'error' | 'success' }) { return <div className={'toast ' + kind} role="status">{kind === 'error' ? <WifiOff size={16} /> : <Check size={16} />}{children}</div>; }

function readableError(error: unknown) {
  const message = error instanceof Error ? error.message : 'Une erreur est survenue.';
  if (message.toLowerCase().includes('failed to fetch')) return 'Connexion impossible. Vérifiez Internet et la configuration Supabase.';
  if (message.includes('RATE_LIMITED')) return 'Trop d’essais. Patientez 15 minutes avant de réessayer.';
  if (message.includes('INVITE_NOT_FOUND')) return 'Ce code ne correspond à aucun ménage. Vérifiez-le et réessayez.';
  if (message.includes('ALREADY_MEMBER')) return 'Cette session appartient déjà à un ménage.';
  if (message.includes('INVALID_FIRST_NAME')) return 'Saisissez un prénom valide.';
  if (message.includes('INVALID_HOUSEHOLD_NAME')) return 'Saisissez un nom de ménage valide.';
  return message;
}

async function setPresence(data: HouseholdData, meal: Meal, date: string, status: PresenceStatus | null) {
  if (!supabase) throw new Error('Connexion indisponible.');
  if (!status) {
    const { error } = await supabase.from('meal_presence').delete().eq('member_id', data.member.id).eq('meal_date', date).eq('meal', meal);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('meal_presence').upsert({ household_id: data.household.id, member_id: data.member.id, meal_date: date, meal, status }, { onConflict: 'member_id,meal_date,meal' });
  if (error) throw error;
}
async function addGuest(data: HouseholdData, date: string, meal: Meal, name: string) {
  const { error } = await supabase!.from('meal_guests').insert({ household_id: data.household.id, meal_date: date, meal, name, created_by: data.member.id });
  if (error) throw error;
}
async function removeGuest(id: string) { const { error } = await supabase!.from('meal_guests').delete().eq('id', id); if (error) throw error; }
async function saveShoppingItem(data: HouseholdData, item: { id?: string; name: string; quantity: string; category_id: number }) {
  const payload = { ...item, household_id: data.household.id, created_by: data.member.id, updated_by: data.member.id };
  const { error } = item.id ? await supabase!.from('shopping_items').update(payload).eq('id', item.id) : await supabase!.from('shopping_items').insert(payload);
  if (error) throw error;
}
async function toggleShopping(data: HouseholdData, item: ShoppingItem) {
  const { error } = await supabase!.from('shopping_items').update({ is_purchased: !item.is_purchased, updated_by: data.member.id }).eq('id', item.id);
  if (error) throw error;
}
async function deleteShoppingItem(id: string) { const { error } = await supabase!.from('shopping_items').delete().eq('id', id); if (error) throw error; }
async function updateHouseholdName(data: HouseholdData, name: string) { const { error } = await supabase!.from('households').update({ name }).eq('id', data.household.id); if (error) throw error; }
async function rotateInviteCode() { const { error } = await supabase!.rpc('rotate_invite_code'); if (error) throw error; }
async function updateMemberName(id: string, first_name: string) { const { error } = await supabase!.from('members').update({ first_name }).eq('id', id); if (error) throw error; }
async function updateColor(id: string, color: string) { const { error } = await supabase!.from('members').update({ color }).eq('id', id); if (error) throw error; }
async function leaveHousehold() { const { error } = await supabase!.rpc('leave_household'); if (error) throw error; }
