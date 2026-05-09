# DSF Converter

Prosta aplikacja web do lokalnego podglądu plików `.DSF`.

## Uruchomienie

Otwórz `index.html` w przeglądarce i wybierz plik DSF z dysku.

## Co obsługuje

- wykrywanie kontenerów OLE/Compound File,
- odczyt katalogu i strumieni OLE,
- rozpoznanie strumienia `DesignerDoc`,
- eksperymentalny render odzyskany z rekordów tekstowych `DesignerDoc`,
- podgląd wydobytych tekstów i zrzutu hex,
- eksport do DOCX, JSON, TXT, CSV oraz surowego strumienia BIN.

Renderer `DesignerDoc` jest heurystyczny. Obecnie odzyskuje teksty, ich przybliżone pozycje oraz surową miniaturę z początku strumienia. Pełna zgodność z Corel/Micrografx Designer wymaga dalszego reverse engineeringu obiektów wektorowych, wypełnień, linii i transformacji.
