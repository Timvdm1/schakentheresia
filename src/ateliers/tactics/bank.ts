export type Goal = 'one' | 'queen' | 'two';

export interface Exercise {
  id: string;
  goal: Goal;
  fen: string;
  /** A verified example, not a whitelist of accepted answers. */
  first: string;
  name: string;
  clue: string;
  insight: string;
  game?: { move: number; played: string; missed: boolean };
}

export const goals = {
  one: 'Mat in één',
  queen: 'Vang de dame',
  two: 'Mat in twee',
} as const;

// Composed positions and short lines from the standard starting position.
// Tests prove the goal against every legal reply, including alternatives.
export const bank: readonly Exercise[] = [
  {
    id: 'rank', goal: 'one', name: 'De achterlijn',
    fen: '6k1/5ppp/3p4/8/1P6/2P5/q4PPP/4R1K1 w - - 0 1',
    first: 'e1e8',
    clue: 'De drie zwarte pionnen sluiten hun eigen koning op. Wie kan de hele achterste rij bestrijken?',
    insight: 'De toren neemt de hele achtste rij. De pionnen op f7, g7 en h7 staan hun eigen koning in de weg.',
  },
  {
    id: 'diagonal', goal: 'one', name: 'Lange dekking',
    fen: '6k1/5pp1/3b4/2p5/7q/8/5PPP/5RK1 b - - 0 1',
    first: 'h4h2',
    clue: 'Volg de diagonaal van de loper op d6. Waar kan de dame veilig naast de koning komen?',
    insight: 'De dame sluit h1 en g1 af. De loper op d6 beschermt haar op h2, dus de koning kan haar niet slaan.',
  },
  {
    id: 'boxed', goal: 'one', name: 'Stikmat',
    fen: '6k1/5ppp/8/8/4n3/8/6PP/6RK b - - 0 1',
    first: 'e4f2',
    clue: 'De koning heeft geen vluchtveld. Welk stuk kan over de witte pionnen springen?',
    insight: 'De eigen toren en pionnen sluiten de koning in. Tegen schaak van een paard kun je niets tussenplaatsen.',
  },
  {
    id: 'scholar', goal: 'one', name: 'Herdersmat',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    first: 'h5f7',
    clue: 'Welk veld vlak naast de zwarte koning vallen de loper en de dame samen aan?',
    insight: 'Op f7 werken dame en loper samen. De koning kan de dame niet pakken: de loper op c4 dekt haar.',
  },
  {
    id: 'open', goal: 'one', name: 'Gekkenmat',
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
    first: 'd8h4',
    clue: 'De f-pion en de g-pion zijn allebei opgeschoven. Kijk naar de diagonaal die naar e1 loopt.',
    insight: 'De dame kijkt van h4 via g3 en f2 naar e1. Wit kan de lijn niet meer blokkeren.',
  },
  {
    id: 'promotion', goal: 'one', name: 'Twee goede keuzes',
    fen: '6k1/1P3ppp/8/8/8/8/5PPP/6K1 w - - 0 1',
    first: 'b7b8q',
    clue: 'Promoveer tot een stuk dat zijwaarts kan aanvallen. Meer dan één keuze klopt.',
    insight: 'Zowel een dame als een toren op b8 zet mat. De drie zwarte pionnen blokkeren elke stap naar voren.',
  },
  {
    id: 'castle', goal: 'one', name: 'Twee routes naar f1',
    fen: '4rkr1/4p1p1/2p5/1p6/8/1P6/2PP2PP/4K2R w K - 0 1',
    first: 'e1g1',
    clue: 'Wit mag hier nog kort rokeren. Waar komt de toren dan terecht?',
    insight: 'Na korte rokade staat de toren op f1 en valt hij de opgesloten koning aan. De toren direct naar f1 spelen werkt ook.',
  },
  {
    id: 'passing', goal: 'one', name: 'Eenmalige kans',
    fen: '8/5K2/7p/R2pP2k/6pp/8/8/8 w - d6 0 1',
    first: 'e5d6',
    clue: 'Zwart speelde net d7–d5. Door en passant te slaan kun je twee pionnen tegelijk uit de lijn halen.',
    insight: 'Na en passant zijn d5 én e5 vrij. De toren geeft mat over de vijfde rij en de witte koning bewaakt g6.',
  },
  {
    id: 'fork', goal: 'queen', name: 'Een koninklijke vork',
    fen: '1q3k2/6pp/8/2N5/8/8/5PPP/6K1 w - - 0 1',
    first: 'c5d7',
    clue: 'Zoek een veld vanwaar het paard tegelijk de koning en de dame aanvalt.',
    insight: 'Het paard op d7 valt f8 én b8 aan. De koning moet eerst weg, dus de dame blijft achter.',
  },
  {
    id: 'discovery', goal: 'queen', name: 'De toren komt vrij',
    fen: '5k1r/5ppb/8/8/8/8/5PP1/1Q5K b - - 0 1',
    first: 'h7e4',
    clue: 'Maak de h-lijn vrij voor de zwarte toren. Blijf met de loper op de diagonaal naar b1.',
    insight: 'De loper stapt opzij en de toren geeft schaak. Op de lijn van g6 tot c2 zijn er vijf goede velden voor de loper.',
  },
  {
    id: 'underpromotion', goal: 'queen', name: 'Kleiner is slimmer',
    fen: '8/1P1k2p1/2q5/2p5/8/6P1/5P1P/6K1 w - - 0 1',
    first: 'b7b8n',
    clue: 'Een nieuwe dame geeft geen schaak. Welk ander stuk valt vanaf b8 tegelijk d7 en c6 aan?',
    insight: 'Een paard op b8 zet de koning schaak én valt de dame op c6 aan. Een dame op b8 doet dat niet.',
  },
  {
    id: 'hidden', goal: 'queen', name: 'Een pion maakt ruimte',
    fen: '6k1/5ppp/8/8/1b6/2p5/1P3PPP/1Q2K2R b K - 0 1',
    first: 'c3c2',
    clue: 'De loper kijkt naar de koning, maar er staat een eigen pion tussen. Wat doet die pion een veld verder?',
    insight: 'De pion opent de diagonaal van de loper en valt de dame aan. Op b1 slaat hij haar en promoveert hij meteen.',
  },
  {
    id: 'corner', goal: 'queen', name: 'Vanuit de hoek',
    fen: '6k1/5ppp/8/8/1n6/7P/6P1/K3Q3 b - - 0 1',
    first: 'b4c2',
    clue: 'De witte koning en dame staan op dezelfde rij. Vanaf welk veld zijn beide één paardensprong weg?',
    insight: 'Vanaf c2 geeft het paard schaak op a1. Geen van de drie koningszetten redt de dame op e1.',
  },
  {
    id: 'ladder', goal: 'two', name: 'De ladder',
    fen: '6k1/5ppp/8/8/3r4/r7/6K1/8 b - - 0 1',
    first: 'd4d2',
    clue: 'De toren op a3 snijdt de derde rij af. Dwing de koning nog één rij terug.',
    insight: 'De ene toren sluit de tweede rij af. De andere springt er niet overheen, maar gaat via de a-lijn naar de eerste rij.',
  },
  {
    id: 'clear', goal: 'two', name: 'De verdediger weglokken',
    fen: '4r1k1/4qppp/8/8/8/8/5PPP/R5K1 b - - 0 1',
    first: 'e7e1',
    clue: 'De toren op a1 bewaakt de achterlijn. Lok hem naar een veld waar je hem met schaak kunt terugslaan.',
    insight: 'De witte toren moet de dame op e1 slaan. De zwarte toren heeft nu vrij baan over de hele e-lijn.',
  },
  {
    id: 'quiet', goal: 'two', name: 'Een stille zet',
    fen: 'k7/8/2K5/8/8/8/8/5R2 w - - 0 1',
    first: 'c6c7',
    clue: 'Eerst hoeft het geen schaak te zijn. Dwing de zwarte koning met jouw koning naar één rand van het bord.',
    insight: 'Met de koning naar c7 of b6 blijft er voor zwart precies één stap over. Dan sluit de toren de laatste lijn af.',
  },
  {
    id: 'decoy', goal: 'two', name: 'Een te volle hoek',
    fen: '5r1k/6pp/7N/8/2Q5/8/5PPP/6K1 w - - 0 1',
    first: 'c4g8',
    clue: 'Lok de toren naar het laatste vluchtveld van zijn eigen koning. Je dame mag daarvoor van het bord.',
    insight: 'De toren moet de dame slaan op g8, want het paard dekt dat veld. Daarna zit de koning opgesloten voor stikmat op f7.',
  },
  {
    id: 'trap', goal: 'two', name: 'De val van Légal',
    fen: 'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P3/2N5/PPPP1PPP/R1BbK2R w KQkq - 0 6',
    first: 'c4f7',
    clue: 'Vergeet de zwarte loper op d1 even. Trek de koning naar e7, tussen de twee witte paarden.',
    insight: 'De loper jaagt de koning naar e7. Daar zet het paard vanaf c3 hem mat op d5, met hulp van zijn collega op e5.',
  },
];
