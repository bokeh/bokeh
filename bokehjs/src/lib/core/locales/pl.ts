import type {Catalog} from "../l10n"

// TODO: generate from `bokehjs/locales/pl.po`, which is extracted from `tr("...")`
// calls (see `make l10n:extract`), and ship as a separate `bokeh-l10n-pl.js` bundle.
/* eslint-disable @stylistic/quote-props -- message IDs are text, quote all of them consistently */
export const pl: Catalog = {
  // tool names
  "Box Select": "Zaznaczanie prostokątem",
  "Box Zoom": "Powiększanie prostokątem",
  "Copy": "Kopiuj",
  "Crosshair": "Celownik",
  "Fullscreen": "Pełny ekran",
  "Help": "Pomoc",
  "Hover": "Podgląd",
  "Lasso Select": "Zaznaczanie lassem",
  "Pan": "Przesuwanie",
  "Poly Select": "Zaznaczanie wielokątem",
  "Redo": "Ponów",
  "Reset": "Resetuj",
  "Save": "Zapisz",
  "Tap": "Kliknięcie",
  "Undo": "Cofnij",
  "Wheel Pan": "Przesuwanie kółkiem",
  "Wheel Zoom": "Powiększanie kółkiem",
  "Zoom In": "Powiększ",
  "Zoom Out": "Pomniejsz",

  // dimensional tooltips
  "{name} (either x, y or both dimensions)": "{name} (w osi x, y lub obu)",
  "{name} (x-axis)": "{name} (oś x)",
  "{name} (y-axis)": "{name} (oś y)",

  // tool menus
  "Open": "Otwórz",
  "Save image as a local file": "Zapisz obraz jako plik lokalny",
  "Copy image to clipboard": "Kopiuj obraz do schowka",
  "Open image in a new tab": "Otwórz obraz w nowej karcie",
  "XY mode": "Tryb XY",
  "X-only": "Tylko X",
  "Y-only": "Tylko Y",
  "Auto mode": "Tryb automatyczny",
  "Pan in both dimensions": "Przesuwanie w obu wymiarach",
  "Pan in x-dimension": "Przesuwanie w osi x",
  "Pan in y-dimension": "Przesuwanie w osi y",
  "Box zoom in both dimensions": "Powiększanie prostokątem w obu wymiarach",
  "Box zoom in x-dimension": "Powiększanie prostokątem w osi x",
  "Box zoom in y-dimension": "Powiększanie prostokątem w osi y",

  "Replace mode": "Tryb zastępowania",
  "Replace the current selection": "Zastąp bieżące zaznaczenie",
  "Append mode": "Tryb dodawania",
  "Append to the current selection (Shift)": "Dodaj do bieżącego zaznaczenia (Shift)",
  "Intersection mode": "Tryb części wspólnej",
  "Intersect with the current selection (Ctrl)": "Część wspólna z bieżącym zaznaczeniem (Ctrl)",
  "Subtraction mode": "Tryb odejmowania",
  "Subtract from the current selection (Shift+Ctrl)": "Odejmij od bieżącego zaznaczenia (Shift+Ctrl)",
  "Symmetric difference with the current selection": "Różnica symetryczna z bieżącym zaznaczeniem",
  "Invert selection": "Odwróć zaznaczenie",
  "Invert the current selection": "Odwróć bieżące zaznaczenie",
  "Clear selection": "Wyczyść zaznaczenie",
  "Clear the current selection and/or selection overlay (Esc)": "Wyczyść bieżące zaznaczenie i/lub jego nakładkę (Esc)",
  "Toggle mode": "Tryb przełączania",
  "Toggle the current selection": "Przełącz bieżące zaznaczenie",
  "Show axis readouts": "Pokaż odczyty osi",
  "Click the question mark to learn more about Bokeh plot tools.": "Kliknij znak zapytania, aby dowiedzieć się więcej o narzędziach wykresów Bokeh.",
  "Perform a Custom Action": "Wykonaj akcję niestandardową",
  "Click Pan": "Przesuwanie kliknięciem",
  "Pan left": "Przesuń w lewo",
  "Pan right": "Przesuń w prawo",
  "Pan up": "Przesuń w górę",
  "Pan down": "Przesuń w dół",
  "Pan west": "Przesuń na zachód",
  "Pan east": "Przesuń na wschód",
  "Pan north": "Przesuń na północ",
  "Pan south": "Przesuń na południe",

  // toolbar
  "More tools": "Więcej narzędzi",

  // hover tool (default tooltips)
  "index": "indeks",
  "data (x, y)": "dane (x, y)",
  "screen (x, y)": "ekran (x, y)",

  // legend
  "No source found": "Nie znaleziono źródła",
  "Invalid field": "Nieprawidłowe pole",

  // widgets (default labels)
  "Button": "Przycisk",
  "Toggle": "Przełącznik",
  "Dropdown": "Lista rozwijana",
  "Light": "Jasny",
  "Dark": "Ciemny",
  "System": "Systemowy",
  "Color scheme": "Schemat kolorów",

  // widgets (internals)
  "Clear": "Wyczyść",
  "Choose a file\u2026": "Wybierz plik\u2026",
  "Choose files\u2026": "Wybierz pliki\u2026",
  "Choose a directory\u2026": "Wybierz katalog\u2026",
  "1 file": "1 plik",
  "{count} files": {
    few: "{count} pliki",
    many: "{count} plików",
    other: "{count} pliku",
  },
  "No results found": "Brak wyników",
  "No choices to choose from": "Brak opcji do wyboru",
  "Only 1 value can be added": "Można dodać tylko 1 wartość",
  "Only {count} values can be added": {
    few: "Można dodać tylko {count} wartości",
    many: "Można dodać tylko {count} wartości",
    other: "Można dodać tylko {count} wartości",
  },
  "Remove {label}": "Usuń {label}",
  "Increment": "Zwiększ",
  "Decrement": "Zmniejsz",
  "Password options": "Opcje hasła",
  "Show password": "Pokaż hasło",
  "Search options": "Opcje wyszukiwania",
  "Show completions": "Pokaż podpowiedzi",
  "Match case": "Uwzględniaj wielkość liter",
  "Ignore diacritics": "Ignoruj znaki diakrytyczne",
  "Includes pattern": "Zawiera wzorzec",
  "Starts with pattern": "Zaczyna się od wzorca",
  "Ends with pattern": "Kończy się wzorcem",
  "Matches a regex": "Pasuje do wyrażenia regularnego",
  "Fuzzy match": "Dopasowanie przybliżone",
  "minimum": "minimum",
  "maximum": "maksimum",
  "range": "zakres",
  "{i} of {n}": "{i} z {n}",
  "(null)": "(brak)",

  // markdown
  "Note": "Uwaga",
  "Tip": "Wskazówka",
  "Important": "Ważne",
  "Warning": "Ostrzeżenie",
  "Caution": "Przestroga",
  "Link to {heading}": "Odnośnik do {heading}",

  // dialogs
  "Pin": "Przypnij",
  "Unpin": "Odepnij",
  "Collapse": "Zwiń",
  "Minimize": "Minimalizuj",
  "Maximize": "Maksymalizuj",
  "Restore": "Przywróć",
  "Close": "Zamknij",

  // notifications
  "Try": "Spróbuj",
  "Client connection was lost permanently. {try} to reconnect manually.": "Połączenie klienta zostało trwale utracone. {try} połączyć się ponownie ręcznie.",
  "Client connection was lost.": "Połączenie klienta zostało utracone.",
  "Reconnecting now.": "Ponowne łączenie.",
  "Reconnection will be attempted in {timeout} s.": "Ponowne połączenie nastąpi za {timeout} s.",

  // plurals (example)
  "{count} points selected": {
    one: "Zaznaczono {count} punkt",
    few: "Zaznaczono {count} punkty",
    many: "Zaznaczono {count} punktów",
    other: "Zaznaczono {count} punktu",
  },
}
