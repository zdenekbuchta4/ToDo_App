# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Osobní ToDo aplikace s asistentskými funkcemi pro Android a Windows. Je to PWA (React 19 + TypeScript + Vite) **bez
vlastního backendu**: data žijí v IndexedDB v zařízení a synchronizují se přes Google Disk a Google Kalendář uživatele.
Uživatel komunikuje česky. Celé UI, hlášky i komentáře v kódu jsou česky; tak v tom pokračujte.

## Příkazy

Node.js je nainstalovaný přes winget a v nové PowerShell relaci nemusí být na PATH. Před `npm`/`npx` obnovte PATH:

```powershell
$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
```

| Účel | Příkaz |
|---|---|
| Vývojový server (http://localhost:5173) | `npm run dev` (v Browser pane je konfigurace `ukoly-dev` v `.claude/launch.json`) |
| Kontrola typů | `npx tsc -b` (žádný linter projekt nemá) |
| Testy | `npm test` (Vitest, prostředí `node`) |
| Jeden testovací soubor / test | `npx vitest run src/lib/parse.test.ts` / `npx vitest run -t "délka"` |
| Produkční build do `dist/` | `npm run build` (= `tsc -b && vite build`) |
| Ikony PWA z `public/favicon.svg` | `npm run icons` |
| Ukázková verze pro artefakt do `dist-artifact/` | `npm run build:artifact` (náhled: konfigurace `ukoly-artifact-preview`, port 4174) |

## Nasazení

- Produkční adresa je `https://scintillating-kitsune-e73001.netlify.app`. Používá se na PC i v Androidu
  (nainstalovaná PWA).
- Nasazuje se ručně: `npm run build` a pak uživatel přetáhne `dist/` do Netlify (Deploys / Drop). Netlify CLI
  ani propojení s webem v projektu nejsou, nasazení za uživatele neprovádějte. Po sestavení mu otevřete `dist`
  v Průzkumníku.
- Web musí mít na Netlify veřejný přístup („Who can see it“ / Make public). S ochranou vrací všechny soubory 401
  a Android pak aplikaci nedovolí nainstalovat, protože manifest se stahuje bez cookies.
- Každá nová adresa musí být v *Authorized JavaScript origins* OAuth klienta v Google Cloud. Zapisuje se bez
  lomítka na konci. Jinak přihlášení skončí chybou `origin_mismatch`.
- Nastavení (Client ID, přihlášení, vybrané kalendáře) je v `localStorage`. Platí tedy pro každé zařízení a každou
  adresu zvlášť. Výjimkou jsou `SHARED_KEYS` v `settings.ts` (cílový kalendář `writeCalendarId` a `syncDateOnly`):
  jdou v `data.json` jako `shared` s `sharedAt` (LWW, při shodě vyhrává Disk, `mergeShared`), aby všechna zařízení
  zapisovala úkoly do stejného kalendáře.
- `localhost:5173` a Netlify mají oddělená data. Uživatel teď používá jen Netlify verzi.
- Když je účet připojený, Nastavení pole Client ID skrývá. Hodnota je v `localStorage['ukoly.settings']`
  (`googleClientId`).
- Chyba `invalid_client` znamená překlep v Client ID.
- Po nasazení se PWA aktualizuje až při dalším spuštění, případně je potřeba ji zavřít a otevřít dvakrát.
- Při nahrávání se musí přenést i podsložka `assets/`. Jinak nová verze nejde nainstalovat a zařízení zůstanou
  na staré. Nejspolehlivější je ZIP obsahu `dist` s lomítky `/` v cestách (`netlify-upload.zip`, je v `.gitignore`)
  přes „Drop new files“. `Compress-Archive` z PowerShellu 5.1 ukládá `\` a nepoužívá se.
- Netlify na bezplatném tarifu vkládá vpravo dole odznak „Powered by Netlify“ (`#nl-badge-frame`), který podle
  tarifu nejde skrýt. `main.tsx` ho detekuje a nastaví `--host-badge`, takže spodní lišta se posune nad něj.
  Odznak neskrývejte.

## Architektura

**Local-first.** Veškeré čtení a zápis UI jde přes Dexie (`src/lib/db.ts`, databáze `ukoly`). Komponenty čtou přes
`useLiveQuery` (hooky v `src/ui/hooks.ts`), takže zápis do DB se do UI promítne sám. Mutace dělejte přes funkce
v `src/lib/tasks.ts` / `src/lib/habits.ts`, ne přímo přes `db.*`. Ty nastavují `updatedAt` a volají
`notifyChange()`, což spustí synchronizaci (debounce 3 s v `startAutoSync`).

**Mazání = tombstone.** Záznamy se nemažou, nastaví se `deleted: true`. Každý seznam proto filtruje `!x.deleted`.
Tombstony úkolů se pročistí po 60 dnech při merge.

**Synchronizace (`src/lib/sync.ts`)** běží v pořadí: nahrání fotek → stažení `data.json` z Drive `appDataFolder` →
`mergeData` (LWW podle `updatedAt`, `src/lib/merge.ts`) → push/pull Kalendáře → nahrání `data.json`, pokud se změnil
`fingerprint` → obnovení událostí → stažení chybějících fotek.
- Nová synchronizovaná tabulka: přidat do `SyncData` a `COLLECTIONS` v `merge.ts`, do `snapshot()` v `sync.ts`
  a do nové `version()` v `db.ts`. Dexie verze jen přidávat, nikdy neměnit stávající.
- Starší klient, který novou kolekci nezná, ji při nahrání zahodí. Uživatele proto upozorněte, ať aktualizuje
  všechna zařízení.
- Fotky jsou v Disku jako samostatné soubory `photo-<id>.jpg`. V `data.json` jsou jen jejich metadata.
  `PhotoMeta.taskId` je obecné id vlastníka (úkol nebo položka nákupu). Ukládání a mazání jde přes
  `storePhoto`/`discardPhoto` v `photos.ts`.

**Nákupní seznam (`src/lib/shop.ts`, UI `src/ui/ShoppingView.tsx`).** Obchody (`shopStores`) a jejich položky
(`shopItems`) jsou synchronizované kolekce (Dexie verze 3). Položka má popis, odkazy a fotky. Smazání obchodu
tombstonuje i jeho položky. `splitShopText` dělí zadání „mléko a chleba, máslo“ na více položek a URL přesune
do odkazů (testy v `shop.test.ts`). Pohledy jsou `shops` (přehled) a `store` (jeden obchod) v `App.tsx`.
Položka může mít `projectId` (bez indexu, „#Projekt“ v zadání přes `takeShopProject`). Projekt pak má dvě části,
Úkoly a Nákupy (`ProjectShopping`). `deleteProject` maže `projectId` i u položek nákupu.

**Nápověda (`src/lib/help.ts`, `src/ui/HelpView.tsx`).** Strukturovaný návod je data v `HELP`. Předčítá ho
`tts.ts` přes `speechSynthesis` po větách (zdarma, v zařízení; bez českého hlasu čte jiným). Při změně nebo
přidání funkce **aktualizujte i nápovědu**. Příklady zadání v nápovědě ověřuje `tts.test.ts` proti `parse.ts`.

**Google bez serveru (`src/lib/google/`).** Google Identity Services token model: popup a access token na 1 hodinu,
bez refresh tokenu. Po vypršení je stav `needs-auth` a uživatel klikne „Obnovit“. Client ID zadává uživatel
v Nastavení (nebo `VITE_GOOGLE_CLIENT_ID` v `.env.local`). Client secret se nikde nepoužívá. Kalendář:
- Úkoly s časem se zapisují jako události s `extendedProperties.private.todoApp=1` a `todoTaskId`.
- `calHash` pozná změnu úkolu.
- Změny událostí se stahují přes `updatedMin`, omezené na posledních 7 dní. Odpověď 410 se ošetřuje.
- `CalEvent.todoTaskId` označuje událost, která je zrcadlem úkolu. Plánovač a přehledy ji nesmí počítat dvakrát.

**Rozpoznávání češtiny (`src/lib/parse.ts`)** je čistě pravidlové:
- Text se porovnává ve verzi bez diakritiky (`fold`). Ta zachovává délku, aby indexy odpovídaly původnímu textu.
- Každé pravidlo `take()` vyřízne rozpoznaný úsek z názvu.
- Pořadí pravidel je důležité (např. čas vs. délka „90 min“ vs. „za 10 minut“). Po každé změně spusťte
  `parse.test.ts`.
- `splitUtterance` dělí diktát na více úkolů.

**Volitelné funkce s Claude (`src/lib/ai.ts`)** jsou chytřejší diktát, úkol z fotky, rozpad na kroky a shrnutí dne.
- Fungují jen s API klíčem, který uživatel zadal v Nastavení (`localStorage`). Bez klíče se tlačítka ✨ nezobrazují.
- Modul se načítá jen dynamicky (`await import('../lib/ai')`), aby SDK nebylo v hlavním bundlu. Statický import
  z UI nepřidávat.
- Volání: model `claude-opus-5-5`, `client.beta.messages.parse` se Zod schématem, server-side fallback
  a kontrola `stop_reason === 'refusal'`.
- Chatový asistent byl na přání uživatele odstraněn (nechce platit za API). Nepřidávat ho zpět bez vyžádání.

**Plánování (`src/lib/planner.ts`)** jsou čisté funkce: volná okna v pracovní době (Nastavení `workStart`/`workEnd`)
a rozvržení úkolů bez času. UI (`Briefing.tsx`, „najít volný čas“ v `TaskDetail.tsx`) vždy jen navrhuje.
**Uživatel výslovně nechce nic plánovat automaticky.** Ukládá se až po potvrzení.

**Běh mimo React.** `main.tsx` spouští smyčky pro synchronizaci, připomínky (`reminders.ts`, jen při otevřené
aplikaci), Pomodoro (`focus.ts`, stav v `localStorage`, přežije reload) a hlídání polohy (`location.ts`, aktivní jen
tehdy, když nějaký úkol má `placeId`). Malý stav mimo DB (nastavení, sync stav, Pomodoro) je ve vlastních store
s `useSyncExternalStore`.

**UI.** `App.tsx` drží navigaci (typ `View`) bez routeru. Parametry URL `?view=`, `?voice=1`, `?new=1` a
`share_*` (Android Sdílet) se zpracují při startu a hned smažou. Zkratky na ikoně a share target jsou v manifestu
ve `vite.config.ts`. Styly jsou v jednom `src/styles.css` s CSS proměnnými pro světlý a tmavý režim. Při šířce
≤ 860 px se zapne mobilní rozložení (vysouvací menu, dialogy zespodu, větší dotykové plochy). Změny UI ověřte
i v mobilním zobrazení (375 px).
- Emulace v Browser pane nemá softwarovou klávesnici. Tlačítka vedle textového pole (např. ➤ v `QuickAdd`)
  proto mají `onPointerDown`/`onMouseDown` s `preventDefault()`.
- Bez toho ťuknutí na telefonu zavře klávesnici, lišta uskočí a klepnutí se ztratí.
- Vzor dodržte u nových tlačítek u spodní lišty.
- Spodní lišty po odeslání pole hned vyčistí a vrátí do něj fokus, takže jde psát další položku i během ukládání.
- Projekty a obchody v menu jdou řadit přetažením (`SortableList` v `src/ui/Sortable.tsx`, pointer events: myš
  kdekoli na položce, dotyk jen za úchyt ⠿, klávesnice Alt + šipka). Pořadí je pole `order`, přečísluje se na
  1, 2, 3… (`src/lib/order.ts`, `reorderProjects`/`reorderStores`) a synchronizuje se. Sbalení sekcí menu je
  v `localStorage['ukoly.navCollapsed']`, tedy zvlášť pro každé zařízení.
- Hlasové zadávání do libovolného pole: komponenta `MicButton` (`src/ui/MicButton.tsx`, sama se skryje
  v artefaktu a bez podpory). Má ji i dialog `askText`.

**Ukázková verze (artefakt na claude.ai).** Ukázková verze je publikovaná jako artefakt na claude.ai.
- Slug je `f011e29f-d1b9-4cdd-8016-b4d0ef2d7ddc`. Publikuje se z `dist-artifact/` přes `publish_files`.
- Sestavuje se `vite build --mode artifact`. `.env.artifact` nastaví `VITE_ARTIFACT=1`, odtud `ARTIFACT`
  v `src/lib/env.ts`.
- Build má relativní `base` a vypnutý service worker.
- Artefakt běží v izolovaném rámu. Nefungují tam service worker, mikrofon, poloha, oznámení, stahování souborů,
  `prompt`/`confirm` ani síť mimo stránku (Google, Claude API).
- V režimu `ARTIFACT` jsou proto tyto části skryté a sync se nespouští.
- Funkce, které v artefaktu nejdou, podmiňte `!ARTIFACT`.
- Na dotazy a potvrzení používejte `askText`/`askConfirm` z `src/ui/dialog.tsx`, nikdy `window.prompt`/`confirm`.
- Názvy souborů v `assets/` mají hash. Při republikování proto použijte `mode: "replace"`.

## Omezení prostředí

- Git: větev `main`, remote `origin` = `https://github.com/zdenekbuchta4/ToDo_App`.
  - Commity se podepisují noreply adresou nastavenou v lokální konfiguraci repozitáře.
  - Push se přihlašuje přes Git Credential Manager. GitHub CLI (`gh`) je nainstalované, ale nepřihlášené.
- Netlify se na GitHub nenapojuje, nasazuje se dál ručně z `dist/`.
- V Browser pane je zablokovaný mikrofon a uživatel tam není přihlášený ke Googlu. Diktování, synchronizace
  a Kalendář se tam otestovat nedají, testovací data se vkládají přímo do IndexedDB. Po testu je smažte
  (`indexedDB.deleteDatabase('ukoly')`, klíče `ukoly.*` v `localStorage`).
- Uživatel nechce platit za externí služby (Google Cloud ani Claude API). Placené řešení nenavrhujte jako nutné.
- Známá omezení PWA: widget na plochu nejde, poloha a upozornění fungují jen s otevřenou aplikací. Spolehlivé
  upozornění zajišťuje Google Kalendář. Plnohodnotné řešení by vyžadovalo nativní obal (Capacitor).
