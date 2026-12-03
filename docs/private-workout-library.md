# Eigen workoutbibliotheek

Open **Instellingen → Eigen workoutbibliotheek → Workouts importeren** en kies
een JSON-bundel. Selecteer daarna in de Workout Editor het juiste trainingsdoel
en een workout met het voorvoegsel **Eigen**. FTP- en ramptests staan bij
**Prestatietest**. Herimport van dezelfde bundel maakt geen duplicaten.

De bundel blijft in de gebruikte browser bij je account; importeer hem op elk
apparaat of bij elke host waarop je de hele bibliotheek wilt gebruiken. Als je
een eigen workout inplant, wordt een kopie van het recept met die training
bewaard. Als je plansynchronisatie inschakelt, kun je die geplande training op
een ander apparaat openen zonder de bundel opnieuw te importeren. Gebruik
daarvoor op alle apparaten een versie met importondersteuning. Vernieuw oude
tabbladen en webapps voordat je zo’n training opent of wijzigt. De bibliotheek
wordt niet meegestuurd met een plansnapshot, wordt niet gepubliceerd en wordt
niet gebruikt voor automatische trainingsvoorstellen. Bewaar de JSON-bundel
apart als back-up.

De duur van de stappen en eventuele FTP-bandbreedtes blijven exact.
Beschikbaarheid wordt in hele minuten geboekt, naar boven afgerond met een
minimum van 15 minuten. Voor de preview en TSS-schatting is het midden van de
vermogensbandbreedte het doel. Gewone workouts kunnen op de normale manier
naar Intervals.icu worden geëxporteerd; de export van eigen prestatietests is
uitgeschakeld, en het importeren of inplannen ervan wijzigt je FTP niet.

## Uitwisselformaat

Een JSON-object met `version: 1` en een `workouts`-array. Elk recept heeft een
stabiele unieke `id`, `title`, `type` en een `steps`-array. Gebruik voor stappen
`seconds`, `percentFtp`, `label` en `kind`; optioneel zijn `cadence` of het paar
`percentFtpLow` en `percentFtpHigh`. `percentFtp` is de richtwaarde, tussen de
eventuele onder- en bovengrens. Een bandbreedte is geen vermogensramp.
Optioneel: `test: true`, `variable: true` (alleen bij tests met variabele
werkelijke duur) en `instructions` als korte tekst.

Geldige typen: `endurance`, `threshold`, `vo2max`, `force`, `skills`,
`anaerobic`, `power`. Stapsoorten: `warmup`, `work`, `recovery`, `endurance`,
`cooldown`. Gebruik voor een aangepaste variant een nieuwe ID; bestaande
recepten worden bij import niet stilzwijgend vervangen.

```json
{"version":1,"workouts":[{"id":"voorbeeld-1","title":"Rustige testbundel","type":"endurance","steps":[{"seconds":1800,"percentFtp":60,"percentFtpLow":55,"percentFtpHigh":65,"kind":"endurance","label":"Rustig tempo"}]}]}
```
