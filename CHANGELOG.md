# Changelog

## v1.8.1 – Eén fietsstatusoverzicht

- Mesocycle bovenaan met FTP, CTL, ATL, TSB en voortgang in één kader.
- Eén fiets-TSS totaal; trainingstijd, sessies en intensieve sessies lopen allemaal van maandag tot vandaag. Dezelfde berekening als de kalender, geen rollende zeven dagen.
- Historische grafiek en skills blijven afzonderlijk; responsive indeling voor desktop en mobiel.

## v1.8.0 – Fiets, kracht & weekkalender

- Vier hoofdtabs: Fiets, Kracht, Kalender en Plan overview. Instellingen blijven via het tandwiel.
- Fietsdashboard met historische Intervals.icu CTL/ATL en één TSS-staaf per uitgevoerde fietsrit; 30/90/183/365 dagen; aparte schaal en doorklik naar trainingsdetails.
- Mesocycle, feitelijke fietsbelasting, laatste zeven dagen en opgeslagen vaardigheidsprofiel; geen toekomstige trainingslijst in het dashboard.
- Kalender toont de hele geselecteerde week (gepland en uitgevoerd, inclusief kracht/joggen), nog geplande TSS en weekdoel; huidige week bij openen. Bestaande matching, evaluaties en bewerken behouden.
- Geen wijziging in trainingsengine, gegevensopslag of Edge Function.

## v1.7.0 – Krachttraining & spierherstel

- Nieuw zelfstandig tabblad Kracht: interactieve spierkaart voor- en achterzijde, werksets per spiergroep, sessieoverzicht en expliciet indicatief herstelmodel.
- Leest native krachtgegevens uit Intervals.icu (o.a. Hevy); behoudt bestaande API-contracten, kalender en fietsengine.
- Primaire/secundaire spiergroepen worden gewogen; opwarmsets en dubbele synchronisaties worden niet meegeteld. Ontbrekende gegevens blijven onbekend.
- Herstel is een lokale, niet-gevalideerde schatting op basis van sets, RPE en verstreken tijd, geen fysiologische meting.

## v1.6.0 · Glass interface

- Responsive desktop and phone interface with translucent cards, landscape background, larger key figures and fixed bottom navigation.
- Existing dashboard sections, desktop calendar with weekly summaries, phone calendar dots, week planning and workout editor remain intact.
- No changes to training logic, data connections, database or stored plan formats.
- Background photo: Ilia Bronskiy, [Unsplash](https://unsplash.com/photos/matterhorn-reflected-in-tranquil-lake-at-sunrise-zermatt-7bYsjkMTqpw), [license](https://unsplash.com/license).

All notable changes to the MTB Training Planner are documented in this file.

## [1.5.7] - 2026-12-03

- De liggende telefoonkalender verdeelt de schermbreedte gelijk over acht kolommen. De weekkolom en alle zeven dagkolommen gebruiken dezelfde kleine tekstmarge.
- De compacte portretkalender en de desktopweergave blijven ongewijzigd.

## [1.5.6] - 2026-12-03

- De uitgebreide telefoonkalender benut in liggende stand de volledige schermbreedte. De weekkolom en alle zeven dagen blijven in beeld; tekst en knoppen aan de randen blijven binnen de veilige zone.
- De compacte portretkalender en de desktopweergave blijven ongewijzigd.

## [1.5.5] - 2026-12-03

- Fit the expanded month calendar, including its week summary and all seven day columns, inside iPhone landscape safe areas without horizontal scrolling. Keep the compact portrait calendar and desktop layout.

## [1.5.4] - 2026-12-03

- Show the active mesocycle week, observed CTL vs. expected CTL on the same date, and recent load/recovery balance on the dashboard.
- Keep sport time and upcoming/completed workouts below; use the Plan Overview rules for remaining and projected cycling load.

## [1.5.3] - 2026-12-03

- Add 10 original built-in recipes for more varied automatic workout proposals. Longer variants of the new interval workouts extend the easy riding before and after the core without changing its effort or recovery.
- No imports, external workout files or data migration.

## [1.0.0] - 2026-11-25

- First stable version: event-based periodization, Friel-inspired skills, progressive and adaptive cycling workouts, calendar, dashboard, availability and explicit Intervals.icu export.
- Reproducible dependency lock, cross-browser regression tests, security audit and cloud concurrency fixes.
- Live acceptance tests confirmed by user; production deployment via GitHub Pages.

## [1.0.0-rc.1]

- Feature freeze: event plans, Friel-inspired training priorities, adaptive workouts and rider feedback.
- Existing availability, calendar summary column, cloud synchronization and explicit export retained.
- Extracted browser persistence; retained existing keys. Added isolated browser regression tests and release documentation.
- Live Supabase/Intervals export and deployment require release acceptance checks.

## [0.2.0] - 2026-11-20

### Added
- Interactive two-week availability calendar.
- Monday-to-Sunday calendar weeks with ISO week numbers.
- Daily availability overrides.
- Date-specific fixed workout descriptions.
- Interactive sliders and exact minute input.
- Immediate calculation of weekly training availability.
- Visual distinction between standard, overridden and unsaved availability.
- Batch saving using atomic PostgreSQL transactions.
- Temporary draft storage using SessionStorage.
- Historical availability snapshots.
- Revision-based concurrency control.
- Automatic synchronization when returning to the application.
- Network error handling and draft preservation.
- Responsive calendar layout for mobile devices.
- Automated unit, service and integration tests.

### Changed
- Weekly availability settings moved to a collapsible section.
- Availability logic separated into domain, state, service, API and presentation modules.
- Improved user feedback and error messages.

### Fixed
- Past dates can no longer be modified through the calendar.
- Changes to standard weekly availability no longer affect frozen historical availability.
- Conflicting changes from multiple devices are detected.

### Known limitations
- Conflict resolution requires manual review.
- Historical snapshots are generated on demand for the current week.
- Full offline application startup is not yet supported.

## [0.1.0]

### Added
- Supabase authentication.
- Weekly training availability configuration.
- Fixed recurring workouts.
- Automatic calculation of weekly training hours.
- Database persistence across devices.
- Row Level Security.
- GitHub Pages deployment.