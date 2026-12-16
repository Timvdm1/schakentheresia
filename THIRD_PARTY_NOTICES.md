# Bronvermeldingen en licenties

De GPLv3-licentie in de projectmap geldt voor de eigen broncode; ze verandert de oorspronkelijke licenties van onderdelen hieronder niet.

| Onderdeel | Herkomst en versie | Licentie en bron |
| --- | --- | --- |
| Stockfish.js Lite, single-threaded | Nathan Rugg, Chess.com en Stockfish-bijdragers, versie 19.0.2 | [GPLv3](public/licenses/COPYING-Stockfish.txt), [overeenkomende bron bij de getagde release](https://github.com/nmrugg/stockfish.js/archive/refs/tags/v19.0.2.tar.gz), [bouwinstructies](https://github.com/nmrugg/stockfish.js/blob/v19.0.2/README.md), [hashes en credits naast de wasm](public/engine/SOURCE.txt) |
| Klassieke schaakstukken | Colin M. L. Burnett; ongewijzigde SVG-bron uit Lichess | [GPLv2 of later](public/licenses/COPYING-Pieces.txt), [bron](https://github.com/lichess-org/lila/tree/5b44d719ec5913dd62aa965f4b8d21e60a00c2c1/public/piece/cburnett) |
| Merida-schaakstukken | Armando Hernandez Marroquin; ongewijzigde SVG-bron uit Lichess | [GPLv2 of later](public/licenses/COPYING-Pieces.txt), [bron](https://github.com/lichess-org/lila/tree/5b44d719ec5913dd62aa965f4b8d21e60a00c2c1/public/piece/merida), [Lichess-bronvermelding](https://github.com/lichess-org/lila/blob/5b44d719ec5913dd62aa965f4b8d21e60a00c2c1/COPYING.md) |
| DM Sans, JetBrains Mono en Space Grotesk | Fontsource Variable 5.3.1 | SIL OFL 1.1: [DM Sans](public/licenses/OFL-DM-Sans.txt), [JetBrains Mono](public/licenses/OFL-JetBrains-Mono.txt), [Space Grotesk](public/licenses/OFL-Space-Grotesk.txt) |
| Phosphor Icons | @phosphor-icons/react 2.1.10 | [MIT](public/licenses/MIT-Phosphor-Icons.txt) |
| chess.js | chess.js 1.4.0 | [BSD-2-Clause](public/licenses/BSD-chess.js.txt) |
| React, React DOM, Scheduler | React 19.3.1, React DOM 19.3.1, Scheduler 0.28.0 | MIT: [React](public/licenses/MIT-React.txt), [React DOM](public/licenses/MIT-React-DOM.txt), [Scheduler](public/licenses/MIT-Scheduler.txt) |
| Three.js | three 0.187.0 | [MIT](public/licenses/MIT-Three.js.txt) |
| Tailwind CSS | tailwindcss 4.3.5 | [MIT](public/licenses/MIT-Tailwind-CSS.txt) |
| Speelgeluiden | Vier voor het project gegenereerde samples; overige effecten worden in de browser gesynthetiseerd | Bestandspaden `public/sounds/` en bron `src/chess/sound.ts`; geen externe sound pack gebruikt volgens de projectbron |
 
De losse enginebestanden zijn ongewijzigd. De hashes in `public/engine/SOURCE.txt` komen overeen met de officiële releasebestanden. Houd de bijbehorende bronverwijzing en de GPL-tekst bij elke verspreide build beschikbaar. Test- en bouwpakketten worden geïnstalleerd via npm; hun licenties komen met hun eigen pakket en staan in `package-lock.json`.
