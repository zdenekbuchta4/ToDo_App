/**
 * Obsah nápovědy (návod k obsluze). Texty se zobrazují i předčítají – pište celé věty, emoji a šipky
 * se při čtení vynechají (viz `speakable` v tts.ts). Při změně funkce aplikace upravte i příslušnou kapitolu.
 */

export type HelpBlock =
  | { p: string }
  | { list: string[] }
  | { steps: string[] }
  | { tip: string }
  | { examples: { say: string; result: string }[] };

export interface HelpSection {
  id: string;
  icon: string;
  title: string;
  blocks: HelpBlock[];
}

export const HELP: HelpSection[] = [
  {
    id: 'uvod',
    icon: '👋',
    title: 'Úvod a instalace',
    blocks: [
      {
        p: 'Úkoly jsou osobní seznam úkolů a pomocník pro telefon s Androidem i pro počítač s Windows. Data se ukládají přímo v zařízení, takže aplikace funguje i bez internetu. Po připojení Google účtu se úkoly synchronizují mezi zařízeními a úkoly s časem se zapisují do Google Kalendáře.',
      },
      { p: 'Aplikaci doporučujeme nainstalovat, pak se otevírá jako samostatná aplikace z ikony.' },
      {
        list: [
          'Android: otevřete adresu aplikace v Chrome, klepněte na tři tečky vpravo nahoře a zvolte Přidat na plochu a potom Instalovat.',
          'Počítač: v Chrome nebo Edge klepněte na ikonu Instalovat v adresním řádku.',
        ],
      },
      {
        p: 'Hlavní menu je vlevo. Na telefonu ho otevřete tlačítkem se třemi čárkami vlevo nahoře. Úkoly přidáváte do pole ve spodní liště.',
      },
    ],
  },
  {
    id: 'pridani',
    icon: '➕',
    title: 'Přidání úkolu',
    blocks: [
      {
        p: 'Napište úkol do pole Nový úkol dole a stiskněte Enter nebo tlačítko se šipkou. Termín, čas a další údaje můžete psát běžnou češtinou přímo do textu. Aplikace je rozpozná a pod polem ukáže, co pochopila.',
      },
      {
        examples: [
          { say: 'zítra v 9 zubař #Zdraví', result: 'zítra v 9:00, projekt Zdraví' },
          { say: 'v pátek odpoledne zavolat do servisu !1', result: 'pátek odpoledne, nejvyšší priorita' },
          { say: 'uklidit garáž v sobotu na 2 hodiny', result: 'sobota, délka 2 hodiny' },
          { say: 'zaplatit nájem každý 15.', result: 'opakuje se měsíčně patnáctého' },
          { say: 'cvičit každé pondělí a čtvrtek v 18:00', result: 'opakování v pondělí a ve čtvrtek' },
          { say: 'koupit dárek @nákup do 20. prosince', result: 'štítek nákup, termín 20. prosince' },
        ],
      },
      {
        list: [
          'Datum: dnes, zítra, pozítří, v pondělí, příští pátek, o víkendu, za týden, 15. 12. nebo 15. prosince.',
          'Čas: v 9, ve 14:30, v poledne, ráno, dopoledne, odpoledne, večer, o půl 8.',
          'Délka: na 30 minut, na hodinu, na půl hodiny nebo jen 90 min.',
          'Projekt začíná znakem mřížka, například #Práce. Neexistující projekt se založí sám.',
          'Štítek začíná zavináčem, například @telefon.',
          'Priorita: !1, !2, !3 nebo slovo důležité či urgentní.',
          'Opakování: denně, každý týden, každé pondělí, každý pracovní den, každý 15., každé 3 dny. Dovětek od splnění počítá další termín od data dokončení.',
          'Odkaz vložený do textu se uloží k úkolu.',
        ],
      },
      { tip: 'Tlačítkem fotoaparátu ve spodní liště připojíte k novému úkolu fotku. Na počítači můžete obrázek vložit i klávesami Ctrl+V.' },
    ],
  },
  {
    id: 'hlas',
    icon: '🎤',
    title: 'Zadávání hlasem',
    blocks: [
      {
        p: 'Klepněte na mikrofon ve spodní liště, na počítači stačí stisknout klávesu V. Řekněte úkol stejně, jako byste ho psali, například: zítra v devět zavolat do servisu.',
      },
      {
        steps: [
          'Mluvte, přepis se zobrazuje průběžně.',
          'Více úkolů najednou oddělte slovem potom nebo další úkol.',
          'Klepnutím na mikrofon nahrávání ukončíte. Text můžete ještě opravit.',
          'Tlačítko Pokračovat ukáže rozpoznané úkoly. Nechtěné odškrtněte a potvrďte Přidat.',
        ],
      },
      {
        p: 'Mikrofon najdete i u dalších textových polí, například u názvu projektu nebo obchodu a u položek a popisů v nákupním seznamu. Nadiktovaný text se vloží do pole, popis se k dosavadnímu textu připojí.',
      },
      {
        tip: 'Diktování funguje v Chrome a Edge a potřebuje internet. Při prvním použití povolte přístup k mikrofonu.',
      },
    ],
  },
  {
    id: 'prehledy',
    icon: '☀️',
    title: 'Přehledy úkolů',
    blocks: [
      {
        list: [
          'Dnes: úkoly na dnešek a úkoly po termínu, spolu s dnešními událostmi z Google Kalendáře. Nahoře je souhrn dne s volným časem.',
          'Nadcházející: úkoly a události po jednotlivých dnech. Nahoře zvolíte, kolik dní dopředu se má zobrazit: 7, 14, 30, 60 nebo 90. Zaškrtnutím Skrýt prázdné dny uvidíte jen dny, kdy něco máte. Úkoly s pozdějším termínem jsou dole v části Později.',
          'Všechny úkoly: všechny nedokončené úkoly.',
          'Bez projektu: úkoly, které nepatří do žádného projektu.',
          'Hotové: dokončené úkoly, odkud je můžete vrátit zpět.',
        ],
      },
      {
        p: 'Úkol dokončíte klepnutím na kroužek vlevo. U opakovaného úkolu se místo dokončení nastaví další termín. Pole Hledat nahoře prohledává názvy, poznámky i štítky úkolů.',
      },
    ],
  },
  {
    id: 'planovani',
    icon: '🗓️',
    title: 'Plánování dne',
    blocks: [
      {
        p: 'V přehledu Dnes je tlačítko Naplánovat den. Aplikace navrhne, kdy během pracovní doby stihnete úkoly bez času, a to mezi událostmi v kalendáři.',
      },
      {
        steps: [
          'Zvolte Dnes nebo Zítra.',
          'Úkoly, které plánovat nechcete, odškrtněte.',
          'Potvrďte uložení. Teprve potom se úkolům nastaví čas.',
        ],
      },
      {
        p: 'V detailu úkolu najdete odkaz najít volný čas. Ten úkolu najde nejbližší volné místo v kalendáři. Pracovní dobu nastavíte v Nastavení v části Plánování.',
      },
      { tip: 'Aplikace nikdy nic neplánuje sama. Vždy jen navrhne a čeká na vaše potvrzení.' },
    ],
  },
  {
    id: 'detail',
    icon: '📝',
    title: 'Detail úkolu',
    blocks: [
      { p: 'Klepnutím na úkol otevřete jeho detail. Všechny změny se ukládají hned.' },
      {
        list: [
          'Datum a čas, u úkolu s časem také délka a připomenutí.',
          'Priorita, projekt a štítky.',
          'Opakování: denně, týdně ve vybrané dny, měsíčně nebo ročně, případně počítané od splnění.',
          'Připomenout na místě, pokud máte v Nastavení uložená místa.',
          'Podúkoly: kontrolní seznam kroků. U každého je vidět, kolik jich je hotovo.',
          'Poznámka, odkazy a fotky. Fotku pořídíte tlačítkem Vyfotit nebo vyberete z galerie.',
          'Tlačítko Smazat dole úkol odstraní.',
        ],
      },
    ],
  },
  {
    id: 'projekty',
    icon: '📁',
    title: 'Projekty',
    blocks: [
      {
        p: 'Projekty třídí úkoly do skupin, například Práce, Domov nebo Zdraví. Nový projekt založíte tlačítkem plus vedle nadpisu Projekty v menu, nebo jen napíšete #Název do zadání úkolu.',
      },
      {
        p: 'Projekt má dvě části: Úkoly a Nákupy. V části Úkoly jsou úkoly projektu, nové přidáte spodním polem. V části Nákupy jsou položky nákupního seznamu přiřazené k projektu, seřazené podle obchodů. Novou položku přidáte řádkem pod nimi: vyberte obchod, napište nebo nadiktujte položku a klepněte na Přidat.',
      },
      {
        p: 'Po otevření projektu ho ikonou tužky přejmenujete a ikonou koše smažete. Úkoly i nákupy ze smazaného projektu zůstanou, jen budou bez projektu.',
      },
      {
        p: 'Pořadí projektů i obchodů v menu změníte přetažením: na počítači chyťte položku myší a posuňte ji nahoru nebo dolů, na telefonu táhněte za úchyt se šesti tečkami vlevo od názvu. Z klávesnice pořadí změníte klávesami Alt a šipka. Klepnutím na nadpis Projekty nebo Nákupy seznam sbalíte a znovu rozbalíte.',
      },
    ],
  },
  {
    id: 'nakup',
    icon: '🛒',
    title: 'Nákupní seznam',
    blocks: [
      {
        p: 'Nákupní seznam je rozdělený podle obchodů, například Kaufland, Hornbach nebo lékárna. Každý obchod má vlastní seznam položek.',
      },
      {
        steps: [
          'V menu v části Nákupy klepněte na plus, nebo otevřete Nákupní seznam a napište název obchodu.',
          'Otevřete obchod a do spodního pole napište položku, třeba mléko, a stiskněte Enter.',
          'Více položek najednou oddělte čárkou nebo slovem a, například: mléko a chleba a máslo. Nad polem uvidíte, kolik položek se přidá.',
          'Při nákupu klepněte na kroužek u položky. Položka se přesune do části V košíku.',
          'Po nákupu košík vyprázdníte odkazem Smazat koupené.',
        ],
      },
      {
        p: 'Mikrofonem ve spodní liště položky nadiktujete, stačí říct například: rohlíky a sýr a jablka. Tlačítkem fotoaparátu připojíte k nové položce fotku, třeba obal výrobku. Odkaz napsaný do textu se uloží k položce.',
      },
      {
        p: 'Položku můžete přiřadit k projektu, třeba barvy a štětce k projektu Rekonstrukce. Stačí do zadání napsat #Rekonstrukce, nebo projekt vybrat v detailu položky. Položka pak zůstává v obchodě a zároveň se ukáže v projektu v části Nákupy.',
      },
      {
        p: 'Klepnutím na položku otevřete její detail. Tam upravíte název, přesunete ji do jiného obchodu, přiřadíte projekt a doplníte popis, například množství, velikost nebo barvu. Dále tam přidáte odkazy na e-shop a fotky. U názvu i popisu je mikrofon pro diktování.',
      },
      {
        p: 'Obchod přejmenujete ikonou tužky a smažete ikonou koše nahoře. Přehled Nákupní seznam ukazuje všechny obchody a kolik v nich zbývá koupit. Nákupní seznam se synchronizuje mezi zařízeními stejně jako úkoly.',
      },
    ],
  },
  {
    id: 'pomodoro',
    icon: '🍅',
    title: 'Pomodoro',
    blocks: [
      {
        p: 'Pomodoro pomáhá soustředit se: pracujete v blocích s krátkými přestávkami. V menu Nástroje otevřete Pomodoro, případně vyberte úkol a délku bloku 15, 25 nebo 50 minut a spusťte odpočet.',
      },
      {
        list: [
          'Po bloku následuje pětiminutová přestávka, po čtyřech blocích delší přestávka 15 minut.',
          'Běžící odpočet je vidět nahoře v liště i v jiných přehledech a vydrží i zavření aplikace.',
          'Dokončené bloky delší než 5 minut se zapisují do přehledu dne a do statistik.',
        ],
      },
    ],
  },
  {
    id: 'navyky',
    icon: '🔥',
    title: 'Návyky',
    blocks: [
      {
        p: 'Návyky jsou věci, které chcete dělat pravidelně, například cvičit nebo číst. Návyk založíte názvem a zvolíte, ve které dny v týdnu ho chcete plnit.',
      },
      {
        p: 'U každého návyku je řada posledních sedmi dnů. Klepnutím na den ho označíte jako splněný. Číslo s plamínkem ukazuje, kolik naplánovaných dnů v řadě jste návyk dodrželi.',
      },
    ],
  },
  {
    id: 'statistiky',
    icon: '📊',
    title: 'Statistiky',
    blocks: [
      {
        p: 'Statistiky ukazují, kolik úkolů jste dokončili, srovnání s předchozím obdobím, čas strávený v Pomodoru a jak se daří plnit návyky. Období přepnete na 7, 14 nebo 28 dní. Najetím nebo klepnutím na sloupec grafu zobrazíte přesné číslo, data lze zobrazit i jako tabulku.',
      },
    ],
  },
  {
    id: 'google',
    icon: '☁️',
    title: 'Google Disk a Kalendář',
    blocks: [
      {
        steps: [
          'Otevřete Nastavení ikonou ozubeného kola.',
          'Do pole Google OAuth Client ID vložte svůj klíč z Google Cloud.',
          'Klepněte na Přihlásit se přes Google a povolte přístup.',
        ],
      },
      {
        p: 'Přihlášení se dělá na každém zařízení zvlášť, stejně jako výběr kalendářů zobrazovaných v přehledech. Data se ukládají do skryté složky aplikace na vašem Google Disku. Úkoly s časem se zapisují do zvoleného kalendáře; tato volba a volba zapisovat i úkoly bez času platí pro všechna zařízení. Úkol jen s datem se do kalendáře zapíše jako celodenní, až když tuto volbu zapnete. Když událost v kalendáři přesunete, změní se i termín úkolu. Události z vybraných kalendářů se zobrazují v přehledech Dnes a Nadcházející.',
      },
      {
        list: [
          'Ikona mráčku nahoře znamená synchronizováno. Klepnutím synchronizujete znovu.',
          'Ikona klíče nebo žlutý pruh s tlačítkem Obnovit: přihlášení vypršelo. Google ho z bezpečnostních důvodů platí jen hodinu, klepněte na Obnovit.',
          'Přeškrtnutý telefon znamená offline. Změny se odešlou po připojení.',
          'Výstražný trojúhelník znamená chybu synchronizace. Podrobnosti uvidíte po najetí na ikonu.',
        ],
      },
      { tip: 'Používejte na všech zařízeních stejnou, aktuální verzi aplikace, aby se synchronizovaly všechny části včetně nákupního seznamu.' },
    ],
  },
  {
    id: 'pripominky',
    icon: '🔔',
    title: 'Připomínky a místa',
    blocks: [
      {
        p: 'U úkolu s časem nastavíte připomenutí, například 15 minut předem. Výchozí hodnotu změníte v Nastavení v části Připomínky. Tam také povolíte oznámení.',
      },
      {
        p: 'Dokud je aplikace otevřená, upozorní sama. Spolehlivé upozornění i se zavřenou aplikací zajistí Google Kalendář, kam se úkoly s časem a připomenutím zapisují.',
      },
      {
        p: 'Připomínka podle místa: v Nastavení v části Místa pro připomínky uložte místo, kde právě jste. V detailu úkolu pak zvolte Připomenout na místě, při příchodu nebo při odchodu. Polohu aplikace hlídá jen tehdy, když je otevřená.',
      },
    ],
  },
  {
    id: 'zkratky',
    icon: '⚡',
    title: 'Sdílení a zkratky',
    blocks: [
      {
        list: [
          'Android Sdílet: v prohlížeči nebo jiné aplikaci zvolte Sdílet a potom Úkoly. Vznikne úkol s odkazem.',
          'Dlouhé podržení ikony aplikace nabídne zkratky Hlasem, Nový úkol, Pomodoro a Nákup.',
          'Na počítači: klávesa N přidá úkol, V spustí diktování a lomítko přesune kurzor do hledání.',
        ],
      },
    ],
  },
  {
    id: 'zaloha',
    icon: '💾',
    title: 'Záloha',
    blocks: [
      {
        p: 'V Nastavení v části Záloha stáhnete všechna data do souboru JSON. Tlačítkem Obnovit ze zálohy je kdykoli nahrajete zpět. Obnovení data sloučí, nic nepřepíše novější verzí.',
      },
    ],
  },
  {
    id: 'claude',
    icon: '✨',
    title: 'Volitelné funkce s Claude',
    blocks: [
      {
        p: 'S vlastním placeným API klíčem pro Claude zadaným v Nastavení přibudou funkce označené hvězdičkami: chytřejší rozbor diktátu, úkol z fotky, rozložení úkolu na kroky a shrnutí dne. Bez klíče aplikace funguje plně, jen tyto funkce se nezobrazí.',
      },
    ],
  },
  {
    id: 'napoveda',
    icon: '🔊',
    title: 'Předčítání nápovědy',
    blocks: [
      {
        p: 'Tlačítko Přehrát celý návod přečte celou nápovědu, tlačítko u kapitoly přečte jen ji. Čtení můžete pozastavit, zastavit nebo zrychlit. Kapitola, která se právě čte, je zvýrazněná.',
      },
      {
        p: 'Předčítá hlas zabudovaný v zařízení, nic se nikam neposílá. Pokud hlas nezní česky, doinstalujte český hlas.',
      },
      {
        list: [
          'Android: Nastavení, Systém, Jazyky, Převod textu na řeč. U preferovaného modulu stáhněte češtinu.',
          'Windows: Nastavení, Čas a jazyk, Řeč, Přidat hlasy, Čeština.',
        ],
      },
    ],
  },
];

/** Text kapitoly k předčtení (nadpis + obsah). */
export function sectionSpeech(s: HelpSection): string {
  const parts: string[] = [s.title + '.'];
  for (const b of s.blocks) {
    if ('p' in b) parts.push(b.p);
    else if ('tip' in b) parts.push('Tip: ' + b.tip);
    else if ('list' in b) parts.push(...b.list.map(endDot));
    else if ('steps' in b) parts.push(...b.steps.map((x, i) => `${i + 1}. krok: ${endDot(x)}`));
    else if ('examples' in b) {
      parts.push('Příklady.');
      for (const e of b.examples) parts.push(`${e.say}, znamená ${endDot(e.result)}`);
    }
  }
  return parts.join(' ');
}

function endDot(s: string): string {
  return /[.!?]$/.test(s) ? s : s + '.';
}
