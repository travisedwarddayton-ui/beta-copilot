/**
 * Every word on the screen, in one place.
 *
 * The product is French. Its users are French, S11.1 governs its generated
 * prose, and nothing about that changes here: `fr` is the default and the only
 * locale a deployment serves.
 *
 * English exists so the interface can be read while it is being designed. It is
 * reached with `?lang=en`, remembered afterwards, and never selected from the
 * browser's own language: a French rep whose handset is set to English must
 * still get the French product, because the copy is the product's voice and not
 * an accessibility preference.
 *
 * Keeping both in one table also makes a missing translation a type error
 * rather than a sentence that silently stays in the wrong language.
 */

export type Locale = "fr" | "en";

export interface Copy {
  dayTitle: string;
  visits: (n: number) => string;
  free: string;
  drive: string;
  ret: string;
  overrun: (d: string) => string;
  behind: (n: number) => string;
  behindOne: string;
  visitsOf: (done: number, required: number) => string;
  plannedVisit: string;
  until: (t: string) => string;
  fixedAt: (t: string) => string;
  remove: string;
  nearby: string;
  nearbyHint: string;
  segmentOnRoute: (segment: string) => string;
  segmentOffRoute: (segment: string, km: string) => string;
  costs: (min: number, left: string) => string;
  add: string;
  noThanks: string;
  toTime: string;
  navigate: string;
  navigateDay: string;
  navigateTruncated: (n: number) => string;
  noPosition: string;
  demo: string;
  demoTitle: string;
  emptyNoData: string;
  emptyNoDataHint: string;
  emptyNothingDue: string;
  copyForCrm: string;
  copied: string;
  copyHint: string;
  draftInMailbox: string;
  draftUnavailable: string;
  transcribedIn: (ms: number) => string;
  moveUp: string;
  moveDown: string;
  addStop: string;
  addStopHint: string;
  cancel: string;
  whyDeclined: string;
  whyDeclinedHint: string;
  skip: string;
  confirmDecline: string;
  planEdited: string;
  offline: string;
  queuedOffline: string;
  queuedCount: (n: number) => string;
  showingCached: (when: string) => string;
  noisyRoom: (db: number) => string;
  viewDay: string;
  viewWeek: string;
  dayNames: string[];
  notReached: (n: number, worst: number) => string;
  weekEmpty: string;
  syncOutlook: string;
  syncedOutlook: (n: number) => string;
  syncUnavailable: string;
  outlookMoved: (n: number) => string;
  extractedByPatterns: string;
  whenRecording: string;
  afterVisit: string;
  afterVisitHint: string;
  duringVisit: string;
  duringVisitHint: string;
  consentWho: string;
  consentPlaceholder: string;
  consentRecorded: (who: string) => string;

  visitTitle: string;
  visitTitleFor: (name: string) => string;
  tapToDictate: string;
  tapToFinish: string;
  listening: string;
  thinking: string;
  confirm: string;
  tooNoisy: string;
  dictatePlaceholder: string;
  save: string;
  saving: string;
  notStored: string;
  ungroundedLead: string;
  interest: Record<string, string>;
  ranges: string;
  objections: string;
  contact: string;
  competitor: string;
  next: string;
  provenance: string;
  draftPrepared: string;

  loading: string;
  planUnavailable: string;
  sessionExpired: string;
  tabPlan: string;
  tabVisit: string;
}

const fr: Copy = {
  dayTitle: "Ma journée",
  visits: (n) => `${n} visite${n > 1 ? "s" : ""}`,   // fr: 0 visite, 1 visite, 2 visites
  free: "Libre",
  drive: "Route",
  ret: "Retour",
  overrun: (d) => `La journée dépasse de ${d}. Retirez une visite.`,
  behind: (n) => `${n} visites de retard`,
  behindOne: "Une visite de retard",
  visitsOf: (done, required) => `${done} visites sur ${required} cette année`,
  plannedVisit: "Visite prévue",
  until: (t) => `jusqu'à ${t}`,
  fixedAt: (t) => `Rendez vous fixé à ${t}`,
  remove: "Retirer",
  nearby: "À proximité",
  nearbyHint: "Prospects sur votre trajet. Rien n'est ajouté sans votre accord.",
  segmentOnRoute: (s) => `Segment ${s}, sur votre trajet`,
  segmentOffRoute: (s, k) => `Segment ${s}, à ${k} du trajet`,
  costs: (min, left) => `Environ ${min} min, il resterait ${left} de libre`,
  add: "Ajouter",
  noThanks: "Non merci",
  toTime: "à",
  navigate: "Y aller",
  navigateDay: "Ouvrir la tournée dans Maps",
  navigateTruncated: (n) => ` (${n} premiers arrêts)`,
  noPosition: "Position indisponible, le trajet du matin n'est pas compté.",
  demo: "démo",
  demoTitle: "Donnée de démonstration, pas une donnée client",
  emptyNoData: "Votre portefeuille n'a pas encore été chargé",
  emptyNoDataHint: "Aucun compte n'est enregistré pour vous. Contactez votre administrateur.",
  emptyNothingDue: "Aucune visite due aujourd'hui.",
  copyForCrm: "Copier pour ProClient",
  copied: "Copie. Collez dans ProClient.",
  copyHint: "En attendant le connecteur, le compte rendu se colle a la main.",
  draftInMailbox: "Brouillon depose dans votre boite mail.",
  draftUnavailable: "Brouillon non depose dans votre boite.",
  transcribedIn: (ms) => `Transcrit en ${(ms / 1000).toFixed(1)} s`,
  moveUp: "Monter",
  moveDown: "Descendre",
  addStop: "Ajouter une visite",
  addStopHint: "Vos comptes les plus en retard, hors journee.",
  cancel: "Annuler",
  whyDeclined: "Pourquoi, si vous voulez le dire",
  whyDeclinedHint: "Facultatif. Cela affine les propositions suivantes.",
  skip: "Sans preciser",
  confirmDecline: "Decliner",
  planEdited: "Journee modifiee. L'ordre que vous avez choisi est conserve.",
  offline: "Hors connexion",
  queuedOffline: "Compte rendu enregistre sur le telephone. Il partira au retour du reseau.",
  queuedCount: (n) => `${n} en attente d'envoi`,
  showingCached: (when) => `Journee enregistree a ${when}. Sans reseau.`,
  noisyRoom: (db) => `Environnement bruyant, ${db} dB. Saisie au clavier.`,
  viewDay: "Jour",
  viewWeek: "Semaine",
  dayNames: ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"],
  notReached: (n, worst) =>
    `${n} comptes non atteints cette semaine. Le plus en retard: ${worst} visites.`,
  weekEmpty: "Aucune visite a planifier cette semaine.",
  syncOutlook: "Envoyer vers Outlook",
  syncedOutlook: (n) => `${n} rendez vous dans votre agenda Outlook.`,
  syncUnavailable: "Outlook non configure. La journee reste ici.",
  outlookMoved: (n) => `${n} visite(s) deplacee(s) dans Outlook, la journee suit.`,
  extractedByPatterns: "Extraction simplifiee: verifiez les champs avant de coller.",
  whenRecording: "Quand dictez vous ?",
  afterVisit: "Après la visite",
  afterVisitHint: "Vous êtes seul, seule votre voix est captée.",
  duringVisit: "Pendant la visite",
  duringVisitHint: "La voix de votre interlocuteur est captée. Son accord est obligatoire.",
  consentWho: "Qui a donné son accord",
  consentPlaceholder: "Nom et fonction de la personne",
  consentRecorded: (who) => `Accord de ${who}, enregistré avec le compte rendu.`,

  visitTitle: "Compte rendu",
  visitTitleFor: (n) => `Compte rendu, ${n}`,
  tapToDictate: "Appuyez pour dicter",
  tapToFinish: "Appuyez pour terminer",
  listening: "Je vous écoute",
  thinking: "Un instant",
  confirm: "Confirmez",
  tooNoisy: "Trop de bruit pour la dictée. Saisissez le compte rendu.",
  dictatePlaceholder: "Ce que vous dictez apparaît ici",
  save: "Enregistrer",
  saving: "Traitement",
  notStored: "Compte rendu non enregistré",
  ungroundedLead: "Ces termes ne correspondent à rien de connu. Corrigez ou reformulez.",
  interest: { eleve: "Intérêt élevé", moyen: "Intérêt moyen", faible: "Intérêt faible", inconnu: "Intérêt non exprimé" },
  ranges: "Gammes",
  objections: "Objections",
  contact: "Interlocuteur",
  competitor: "Concurrence",
  next: "Suite",
  provenance: "Provenance",
  draftPrepared: "Brouillon préparé. Rien ne part sans votre validation.",

  loading: "Chargement",
  planUnavailable: "Plan indisponible",
  sessionExpired: "Session expirée, reconnectez vous",
  tabPlan: "Plan",
  tabVisit: "Visite",
};

const en: Copy = {
  dayTitle: "My day",
  visits: (n) => `${n} visit${n === 1 ? "" : "s"}`,   // en: 0 visits, 1 visit, 2 visits
  free: "Free",
  drive: "Driving",
  ret: "Return",
  overrun: (d) => `The day runs ${d} over. Drop a visit.`,
  behind: (n) => `${n} visits behind`,
  behindOne: "One visit behind",
  visitsOf: (done, required) => `${done} of ${required} visits this year`,
  plannedVisit: "Visit planned",
  until: (t) => `until ${t}`,
  fixedAt: (t) => `Appointment fixed for ${t}`,
  remove: "Remove",
  nearby: "Nearby",
  nearbyHint: "Prospects on your route. Nothing is added without your say so.",
  segmentOnRoute: (s) => `${s} segment, on your route`,
  segmentOffRoute: (s, k) => `${s} segment, ${k} off route`,
  costs: (min, left) => `About ${min} min, ${left} free would remain`,
  add: "Add",
  noThanks: "No thanks",
  toTime: "to",
  navigate: "Directions",
  navigateDay: "Open the day in Maps",
  navigateTruncated: (n) => ` (first ${n} stops)`,
  noPosition: "Position unavailable, the morning drive is not counted.",
  demo: "demo",
  demoTitle: "Seeded row, not client data",
  emptyNoData: "Your book has not been loaded yet",
  emptyNoDataHint: "No accounts are on record for you. Ask your administrator.",
  emptyNothingDue: "Nothing is due today.",
  copyForCrm: "Copy for ProClient",
  copied: "Copied. Paste into ProClient.",
  copyHint: "Until the connector lands, the note is pasted by hand.",
  draftInMailbox: "Draft placed in your mailbox.",
  draftUnavailable: "Draft was not placed in your mailbox.",
  transcribedIn: (ms) => `Transcribed in ${(ms / 1000).toFixed(1)} s`,
  moveUp: "Move up",
  moveDown: "Move down",
  addStop: "Add a visit",
  addStopHint: "Your most overdue accounts, not already in the day.",
  cancel: "Cancel",
  whyDeclined: "Why, if you want to say",
  whyDeclinedHint: "Optional. It sharpens what gets proposed next.",
  skip: "Without saying",
  confirmDecline: "Decline",
  planEdited: "Day changed. The order you chose is kept.",
  offline: "Offline",
  queuedOffline: "Note saved on the handset. It will go when the network returns.",
  queuedCount: (n) => `${n} waiting to send`,
  showingCached: (when) => `Day saved at ${when}. No network.`,
  noisyRoom: (db) => `Noisy environment, ${db} dB. Typed entry.`,
  viewDay: "Day",
  viewWeek: "Week",
  dayNames: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  notReached: (n, worst) =>
    `${n} accounts not reached this week. The furthest behind: ${worst} visits.`,
  weekEmpty: "Nothing to plan this week.",
  syncOutlook: "Send to Outlook",
  syncedOutlook: (n) => `${n} appointments in your Outlook calendar.`,
  syncUnavailable: "Outlook not configured. The day stays here.",
  outlookMoved: (n) => `${n} visit(s) moved in Outlook, the day follows.`,
  extractedByPatterns: "Simplified extraction: check the fields before pasting.",
  whenRecording: "When are you dictating?",
  afterVisit: "After the visit",
  afterVisitHint: "You are alone; only your own voice is captured.",
  duringVisit: "During the visit",
  duringVisitHint: "Your counterpart's voice is captured. Their consent is required.",
  consentWho: "Who gave consent",
  consentPlaceholder: "Name and role of the person",
  consentRecorded: (who) => `Consent from ${who}, stored with the note.`,

  visitTitle: "Visit note",
  visitTitleFor: (n) => `Visit note, ${n}`,
  tapToDictate: "Tap to dictate",
  tapToFinish: "Tap to finish",
  listening: "Listening",
  thinking: "One moment",
  confirm: "Confirm",
  tooNoisy: "Too noisy to dictate. Type the note instead.",
  dictatePlaceholder: "What you dictate appears here",
  save: "Save",
  saving: "Working",
  notStored: "Note not stored",
  ungroundedLead: "These terms match nothing on record. Correct them or rephrase.",
  interest: { eleve: "High interest", moyen: "Moderate interest", faible: "Low interest", inconnu: "Interest not stated" },
  ranges: "Ranges",
  objections: "Objections",
  contact: "Contact",
  competitor: "Competitor",
  next: "Next",
  provenance: "Provenance",
  draftPrepared: "Draft prepared. Nothing is sent without your approval.",

  loading: "Loading",
  planUnavailable: "Plan unavailable",
  sessionExpired: "Session expired, sign in again",
  tabPlan: "Plan",
  tabVisit: "Visit",
};

const TABLE: Record<Locale, Copy> = { fr, en };

const KEY = "beta.uiLocale";

/**
 * The locale in force.
 *
 * `?lang=en` selects and remembers it; `?lang=fr` puts it back. The browser's
 * own language is deliberately not consulted.
 */
export function currentLocale(): Locale {
  if (typeof window === "undefined") return "fr";
  const asked = new URLSearchParams(window.location.search).get("lang");
  if (asked === "en" || asked === "fr") {
    try { window.localStorage.setItem(KEY, asked); } catch { /* private browsing */ }
    return asked;
  }
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved === "en" || saved === "fr") return saved;
  } catch { /* private browsing */ }
  return "fr";
}

export const t: Copy = TABLE[currentLocale()];
export const locale: Locale = currentLocale();
