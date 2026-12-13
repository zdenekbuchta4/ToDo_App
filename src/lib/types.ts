/** Datum ve tvaru YYYY-MM-DD (místní čas). */
export type ISODate = string;
/** Čas ve tvaru HH:MM (místní čas). */
export type HHMM = string;

export type Priority = 1 | 2 | 3 | 4; // 1 = nejvyšší, 4 = bez priority

export interface Recurrence {
  freq: 'day' | 'week' | 'month' | 'year';
  interval: number;
  /** Dny v týdnu pro freq = 'week' (0 = pondělí … 6 = neděle). */
  weekdays?: number[];
  /** Další termín počítat od data splnění, ne od původního termínu. */
  fromCompletion?: boolean;
}

export interface TaskLink {
  id: string;
  url: string;
  title?: string;
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  done: boolean;
  doneAt?: number;
  dueDate?: ISODate;
  dueTime?: HHMM;
  durationMin?: number;
  priority: Priority;
  projectId?: string;
  labels: string[];
  recurrence?: Recurrence;
  /** Připomenutí N minut před termínem (u úkolů s časem). */
  reminderMin?: number;
  links: TaskLink[];
  photoIds: string[];
  order: number;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
  /** Propojení s Google Kalendářem. */
  calendarId?: string;
  calendarEventId?: string;
  /** Otisk polí odeslaných do kalendáře – podle něj se pozná, že je potřeba událost aktualizovat. */
  calHash?: string;
  /** Podúkoly (kontrolní seznam). */
  subtasks?: Subtask[];
  /** Připomínka podle místa. */
  placeId?: string;
  placeTrigger?: 'arrive' | 'leave';
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
  estimateMin?: number;
}

/** Uložené místo pro připomínky podle polohy. */
export interface Place {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusM: number;
  updatedAt: number;
  deleted?: boolean;
}

/** Návyk – sleduje se, ve které dny byl splněn. */
export interface Habit {
  id: string;
  name: string;
  color: string;
  /** Dny v týdnu (0 = pondělí … 6 = neděle); prázdné = každý den. */
  weekdays: number[];
  /** Data (YYYY-MM-DD), kdy byl návyk splněn. */
  log: ISODate[];
  order: number;
  updatedAt: number;
  deleted?: boolean;
}

/** Dokončený blok soustředění (Pomodoro). */
export interface FocusSession {
  id: string;
  taskId?: string;
  start: number;
  minutes: number;
  updatedAt: number;
  deleted?: boolean;
}

export interface Project {
  id: string;
  name: string;
  color: string;
  order: number;
  updatedAt: number;
  deleted?: boolean;
}

/** Obchod v nákupním seznamu (Kaufland, Hornbach…). */
export interface ShopStore {
  id: string;
  name: string;
  color: string;
  order: number;
  updatedAt: number;
  deleted?: boolean;
}

/** Položka nákupního seznamu v daném obchodě. */
export interface ShopItem {
  id: string;
  storeId: string;
  /** Volitelný projekt – položka se pak ukáže i v projektu (v části Nákupy). */
  projectId?: string;
  title: string;
  notes: string;
  links: TaskLink[];
  photoIds: string[];
  /** Koupeno (v košíku). */
  done: boolean;
  doneAt?: number;
  order: number;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

/** Metadata fotky (synchronizují se); samotná data jsou v tabulce photoBlobs. */
export interface PhotoMeta {
  id: string;
  /** Vlastník fotky: id úkolu nebo položky nákupního seznamu. */
  taskId: string;
  mime: string;
  width: number;
  height: number;
  driveFileId?: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface PhotoBlob {
  id: string;
  blob: Blob;
  thumb: Blob;
}

/** Událost z Google Kalendáře uložená pro zobrazení offline. */
export interface CalEvent {
  id: string; // calendarId + '|' + eventId
  calendarId: string;
  eventId: string;
  title: string;
  start: number; // ms
  end: number; // ms
  allDay: boolean;
  /** YYYY-MM-DD pro celodenní události (začátek, konec exkluzivně). */
  startDate?: ISODate;
  endDate?: ISODate;
  color?: string;
  location?: string;
  htmlLink?: string;
  todoTaskId?: string;
}

export interface MetaRow {
  key: string;
  value: unknown;
}
