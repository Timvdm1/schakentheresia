# SchakenTheresia

Een Nederlandstalige schaaksite voor één browser of een privépartij met een kamercode. Veldschaak is de naam in de interface. Speel lokaal met twee spelers of tegen Stockfish, of kies vóór de eerste zet een atelier.

- **Tactiekatelier:** 18 vaste oefeningen, hints en oefeningen uit eigen partijen.
- **Partijfilm:** kijk partijen terug, probeer een andere zet en exporteer een PGN.
- **Clubavond:** speel op één scherm een best-of-3 of best-of-5 met kleurwissels.
- **Online:** twee spelers gebruiken een kamercode op een eigen installatie. Geen registratie nodig.

## Lokaal starten

Gebruik Node.js 24 en npm. Open een terminal in deze map:

```sh
npm ci
npm run dev
```

Open [localhost:5173](http://127.0.0.1:5173). Lokaal spelen, Stockfish en de ateliers werken zonder een account of externe API. Gebruik `npm run build` om de offline app en productiebestanden in `dist/` te bouwen.

Test ook de online stand met een eigen lokale Worker. Stop eerst Vite, bouw de app en start de lokale Worker:

```sh
npm run build
npm run dev:worker
```

Open [localhost:8788](http://127.0.0.1:8788) in twee browserprofielen om een nieuwe testpartij te starten. Deze configuratie staat niet in verbinding met een bestaande installatie. Lokaal gemaakte kamers, browseropslag en partijen worden niet overgezet. Zie [veiligheidsnotities](SECURITY.md) voor wat nodig is als je zelf ooit een openbare installatie wilt beheren.

## Bijdragen

```sh
npm run typecheck
npm test
npm run build
```

Meld gewone fouten met stappen en verwachte/werkelijke uitkomst. Gebruik een nieuwe testpartij en deel geen echte kamercodes, cookies, spelersgegevens of productie-instellingen.

## Licenties

De eigen projectbron is [GPLv3](LICENSE). Externe onderdelen behouden hun eigen licenties; zie [bronvermeldingen en licenties](THIRD_PARTY_NOTICES.md). In de draaiende app staan dezelfde gegevens op `/licenties.html`.
