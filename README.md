# Úkoly – ToDo list a osobní asistent

Instalovatelná webová aplikace (PWA) pro Android a Windows. Data se ukládají v zařízení (funguje offline) a po
přihlášení Googlem se synchronizují přes váš Google Disk a Google Kalendář.

## Co umí (etapa 1)

| Funkce | Jak |
|---|---|
| Rychlé zadání v češtině | `zítra v 9 zubař na hodinu #Zdraví @telefon !1` – rozpozná datum, čas, délku, projekt, štítek, prioritu |
| Opakování | `každý den`, `každé pondělí a středu`, `každý pracovní den`, `každé 2 týdny`, `každý 15.`, `… od splnění` |
| Hlasové zadání | 🎤 → diktujte, více úkolů oddělte „potom“ / „další úkol“ → zkontrolujete a uložíte |
| Fotky | 📷 v zadání nebo v detailu: vyfotit, z galerie, na PC přetáhnout nebo vložit Ctrl+V |
| Odkazy | URL v textu se uloží jako odkaz; v detailu lze přidat další; Android: **Sdílet → Úkoly** |
| Google Kalendář | úkoly s časem se zapisují jako události (s upozorněním); přesun události v Kalendáři se promítne zpět do úkolu; události z kalendáře se zobrazují v přehledu Dnes / Nadcházející |
| Synchronizace | telefon ↔ PC přes skrytou složku aplikace ve vašem Google Disku |
| Přehledy | Dnes (časová osa s událostmi), Nadcházející (okno 7–90 dní, volitelně bez prázdných dnů), Všechny, Projekty, Hotové, hledání |
| Zkratky na PC | `n` nový úkol, `v` hlasem, `/` hledat, `Esc` zavřít |
| Volitelně: Claude | s vlastním API klíčem (Nastavení) lépe rozumí volnému diktátu |

## Co umí (etapa 2 – plánování)

| Funkce | Jak |
|---|---|
| Přehled dne | nahoře v **Dnes**: počet úkolů a událostí, co je po termínu, kolik je volna a nejdelší volný blok |
| Naplánovat den | **🗓️ Naplánovat den** rozvrhne úkoly bez času do volných míst mezi událostmi (dnes nebo zítra). Nic se neuloží, dokud návrh nepotvrdíte; jednotlivé položky lze odškrtnout. Pracovní doba se nastavuje v Nastavení. |
| Najít volný čas | v detailu úkolu **🔍 najít volný čas** – nejbližší volné místo dané délky v příštích 14 dnech |
| Podúkoly | v detailu úkolu, s odhadem času; v seznamu se ukazuje ☑ 2/5 |
| ✨ Rozložit na kroky | *(Claude)* navrhne 3–8 kroků s odhadem minut |
| ✨ Úkol z fotky | *(Claude)* přidejte fotku v zadání → **Rozpoznat úkol z fotky**: složenka → „Zaplatit…“ s datem splatnosti a částkou, plakát → akce s datem a časem, lístek → položky |
| ✨ Shrnutí dne | *(Claude)* krátké ranní shrnutí v přehledu dne |

Funkce označené *(Claude)* jsou volitelné a placené: potřebují vlastní API klíč z <https://console.anthropic.com>
(Nastavení → Claude). Bez klíče se nezobrazují. Klíč zůstává jen v zařízení.

## Co umí (etapa 3)

| Funkce | Jak |
|---|---|
| 🍅 Pomodoro | 15 / 25 / 50 min soustředění k vybranému úkolu, pak pauza 5 min (po 4 blocích 15 min). Běží i po obnovení stránky, ukazatel v horní liště, oznámení po skončení. |
| 🔥 Návyky | týdenní mřížka, dny v týdnu (nebo každý den), série splnění; zpětně lze odškrtnout i předchozí dny |
| 📊 Statistiky | hotové úkoly a minuty soustředění za 7 / 14 / 28 dní, srovnání s předchozím obdobím, úspěšnost návyků; přepínač na tabulku |
| 📍 Připomínky podle místa | Nastavení → **Přidat místo, kde právě jsem**; v detailu úkolu **Připomenout na místě** (při příchodu / odchodu) |
| Zkratky z ikony | dlouhé podržení ikony na Androidu (pravé tlačítko ve Windows): Hlasem, Nový, Pomodoro |
| Offline | vše funguje bez internetu, synchronizuje se po připojení (kromě diktování a funkcí s Claude) |

Návyky, soustředění a místa se synchronizují mezi zařízeními stejně jako úkoly.

## Nákupní seznam a nápověda

| Funkce | Jak |
|---|---|
| 🛒 Nákupní seznam | v menu **Nákupy** založte obchod (Kaufland, Hornbach…), dole pište nebo diktujte položky; „mléko a chleba, máslo“ vytvoří tři. Položka může mít popis, odkaz a fotku. Koupené jdou do „V košíku“. Položku lze přiřadit k projektu (`#Projekt` nebo v detailu); projekt pak má části **Úkoly** a **Nákupy**. Synchronizuje se přes Disk. |
| ❓ Nápověda | vlevo dole; strukturovaný návod ke všem funkcím, tlačítko **Přehrát celý návod** nebo 🔊 u kapitoly předčítá hlasem zařízení (zdarma) |

Nákupní seznam je nová synchronizovaná kolekce: aktualizujte aplikaci na **všech** zařízeních, starší verze by ho
při synchronizaci zahodila.

## Spuštění na PC (vývoj)

```powershell
npm install
npm run dev
```

Aplikace poběží na http://localhost:5173. Testy: `npm test`, produkční sestavení: `npm run build` (výstup ve `dist/`).

## Jednorázové nastavení Google (cca 10 minut)

Aplikace nemá vlastní server – přihlašujete se přímo ke Googlu. K tomu potřebuje vlastní „Client ID“:

1. Otevřete <https://console.cloud.google.com/> a vytvořte nový projekt (např. „Ukoly“).
2. **APIs & Services → Library**: zapněte **Google Calendar API** a **Google Drive API**.
3. **APIs & Services → OAuth consent screen** (Google Auth Platform):
   - User type **External**, název aplikace „Úkoly“, váš e-mail.
   - **Data access / Scopes**: přidejte `.../auth/calendar.events`, `.../auth/calendar.calendarlist.readonly`, `.../auth/drive.appdata`.
   - **Audience / Test users**: přidejte svůj Google účet (aplikace může zůstat v režimu Testing).
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type **Web application**.
   - **Authorized JavaScript origins**: `http://localhost:5173` a později i adresa, kde bude aplikace zveřejněná (např. `https://ukoly.netlify.app`).
5. Zkopírujte **Client ID** (končí na `.apps.googleusercontent.com`) a vložte ho v aplikaci do **Nastavení → Google účet**
   (nebo do souboru `.env.local` jako `VITE_GOOGLE_CLIENT_ID=...`).
6. Klikněte **Přihlásit se přes Google** a povolte přístup.

> V režimu Testing Google zobrazí upozornění „Google tuto aplikaci neověřil“ – je to v pořádku, jde o vaši vlastní aplikaci.

## Ukázková verze (artefakt v Claude)

`npm run build:artifact` sestaví do `dist-artifact/` verzi, která běží jako artefakt na claude.ai.
Data v ní zůstávají jen v prohlížeči. Nemá synchronizaci s Googlem, diktování, oznámení ani připomínky podle místa.
Slouží k vyzkoušení a předvedení aplikace.

## Instalace do telefonu a PC

Pro instalaci do telefonu musí aplikace běžet na adrese s HTTPS (např. Netlify, Vercel nebo GitHub Pages – zdarma).
Obsah složky `dist/` stačí nahrát jako statický web. Poté:

- **Android (Chrome)**: otevřít adresu → menu ⋮ → **Přidat na plochu / Instalovat aplikaci**. Poté se „Úkoly“ objeví i v nabídce **Sdílet**.
- **Windows (Edge / Chrome)**: otevřít adresu → ikona instalace v adresním řádku → **Instalovat**. Aplikace dostane vlastní okno a ikonu v Start menu.

## Známá omezení

- **Přihlášení Google platí 1 hodinu.** Poté aplikace zobrazí „Obnovit“ a jedním klepnutím se přihlášení obnoví
  (bez vlastního serveru to jinak nejde). Data v zařízení zůstávají a synchronizují se po obnovení.
  Řešení bez klepání přinese malá serverová funkce při zveřejnění aplikace.
- **Upozornění se zavřenou aplikací** zajišťuje Google Kalendář (u úkolů s časem). Samotná aplikace upozorňuje, jen když je otevřená.
- **Diktování** používá rozpoznávání řeči prohlížeče (Chrome/Edge) a potřebuje internet.
- **Název webu u odkazu** se nedohledává automaticky (prohlížeč to bez serveru nedovolí) – zobrazuje se doména; při sdílení z Androidu se převezme název stránky.
- Úkoly bez času se do kalendáře zapisují jen po zapnutí v Nastavení.
- **Připomínky podle místa** fungují, jen dokud je aplikace otevřená (i v pozadí, pokud ji systém neuspí). Zavřená webová
  aplikace polohu sledovat nemůže – spolehlivé hlídání i po zavření by vyžadovalo nativní obal (např. Capacitor).
- **Widget na plochu** webová aplikace mít nemůže; náhradou jsou zkratky z ikony (dlouhé podržení) a sdílení do aplikace.
- Po aktualizaci aplikaci otevřete na **obou zařízeních**, aby se nová verze stáhla všude (starší verze by při synchronizaci
  nové údaje – návyky, Pomodoro, místa – neznala).

## Struktura

```
src/
  lib/          logika bez UI
    parse.ts        rozpoznávání češtiny (+ parse.test.ts)
    recurrence.ts   opakování (+ testy)
    tasks.ts        práce s úkoly a projekty
    db.ts           IndexedDB (Dexie)
    photos.ts       zmenšení a uložení fotek
    speech.ts       diktování
    sync.ts         synchronizace Disk + Kalendář
    merge.ts        slučování dat ze dvou zařízení (+ testy)
    google/         přihlášení, Kalendář, Disk
    planner.ts      volná okna a návrh rozvrhu (+ planner.test.ts)
    habits.ts       návyky, záznamy soustředění, místa
    focus.ts        časovač Pomodoro
    location.ts     hlídání polohy pro připomínky
    ai.ts           volitelné funkce s Claude (diktát, fotka, kroky, shrnutí)
  ui/           komponenty
  App.tsx       rozvržení a navigace
```
