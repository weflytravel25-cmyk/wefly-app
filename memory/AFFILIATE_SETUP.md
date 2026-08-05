# WeFly · Guida Attivazione Programmi Affiliate

Tutte le credenziali vanno inserite in `/app/backend/.env`. Dopo ogni modifica, riavvia il backend:
```bash
sudo supervisorctl restart backend
```

Il tracking UTM (`utm_source=wefly&utm_medium=app&utm_campaign={itinerary_id}&utm_content={category}`) è **SEMPRE attivo**, anche senza affiliate ID.
Questo ti permette di misurare click e conversioni da subito su Google Analytics / Plausible / partner dashboard.

---

## 1. Booking.com Partner (Affiliate)
- Registrati: https://partner.booking.com/en-gb/affiliate-partner-programme
- Dopo l'approvazione riceverai un **AID (Affiliate ID)** numerico (es. `1234567`)
- Aggiungi in `.env`:
  ```
  BOOKING_AID=1234567
  ```
- URL generato: `?aid=1234567&label=wefly-{itinerary_id}` — il campo `label` ti identifica ogni itinerario per il tracking.

## 2. GetYourGuide Publisher
- Registrati: https://partner.getyourguide.com/en-us/publisher
- Dopo l'approvazione ricevi un **Partner ID** alfanumerico (es. `ABCDE12`)
- Aggiungi in `.env`:
  ```
  GETYOURGUIDE_PARTNER_ID=ABCDE12
  ```
- URL generato: `?partner_id=ABCDE12&cmp=wefly-{itinerary_id}`

## 3. Skyscanner Travel Partners
- Registrati: https://partners.skyscanner.net/affiliates
- Dopo l'approvazione ricevi un **Associate ID** (es. `wefly-eu`)
- Aggiungi in `.env`:
  ```
  SKYSCANNER_ASSOCIATE_ID=wefly-eu
  ```

## 4. Amazon Associates
- Registrati: https://affiliate-program.amazon.com/ (o `.it` per l'Italia)
- Ricevi un **tag ID** (es. `wefly-20` per USA, `wefly-21` per IT)
- Aggiungi in `.env`:
  ```
  AMAZON_TAG=wefly-20
  ```
- **Attenzione**: usa il tag della corretta country (US, IT, DE, ES, FR, UK) — puoi crearli tutti nel dashboard e cambiare tag in base alla lingua utente in una prossima iterazione.

## 5. Tripadvisor Affiliate
- Registrati: https://tripadvisor.mediadl.com/  (via Sovrn Commerce / Impact)
- Ricevi un **partner ID** (es. `12345`)
- Aggiungi in `.env`:
  ```
  TRIPADVISOR_PARTNER_ID=12345
  ```

## 6. FlixBus (via Awin)
- Registrati come publisher Awin: https://ui.awin.com/awin-signup/publisher
- Applica al programma **FlixBus** dentro Awin. Riceverai:
  - `awinmid` (Merchant ID, univoco di FlixBus): es. `12345`
  - `awinaffid` (il tuo Publisher ID Awin): es. `67890`
- Aggiungi in `.env` (comma-separated):
  ```
  FLIXBUS_AWIN_IDS=12345,67890
  ```
- URL generato: passa attraverso `awin1.com/cread.php?awinmid=X&awinaffid=Y&ued={URL}`

## 7. Expedia Group (via Impact / CJ)
- Registrati: https://www.expediapartnersolutions.com/affiliate
- Dopo l'attivazione ricevi:
  - `siteid`: es. `1` (numero brand Expedia)
  - `camref`: es. `1101lPHnV` (la tua Impact affiliate string)
- Aggiungi in `.env`:
  ```
  EXPEDIA_SITEID=1
  EXPEDIA_CAMREF=1101lPHnV
  ```

## 8. GoOpti (via Awin)
- Come FlixBus, applica al programma GoOpti dentro Awin
- Aggiungi in `.env`:
  ```
  GOOPTI_AWIN_IDS=<mid>,<affid>
  ```

## 9. Revolut Referral
- Nel tuo account Revolut → "Invita amici" → copia il link personale
- Aggiungi in `.env`:
  ```
  REVOLUT_REFERRAL_URL=https://revolut.com/referral/?referral-code=xxxxx
  ```

## 10. Saily eSIM
- Registrati come affiliato: https://saily.com/business/affiliates/
- Riceverai un link personalizzato (es. `https://saily.com?a_aid=wefly`)
- Aggiungi in `.env`:
  ```
  SAILY_REFERRAL_URL=https://saily.com?a_aid=wefly
  ```

## 11. NordVPN Affiliate
- Registrati: https://nordvpn.com/affiliate/
- Riceverai un link tracciato
- Aggiungi in `.env`:
  ```
  NORDVPN_REFERRAL_URL=https://nordvpn.com/?ref=wefly
  ```

---

## Verifica rapida
Dopo aver popolato le variabili in `.env`:
```bash
sudo supervisorctl restart backend
curl -s http://localhost:8001/api/explore/deals | python -m json.tool
```
Ogni URL deve contenere il tuo affiliate ID (`aid=…`, `partner_id=…`, `associateid=…`, ecc.) e i parametri UTM.

## Compliance
- Rispetta i **Terms of Service** di ogni programma (obbligo di disclosure "link affiliate")
- Aggiungi in-app o in Privacy Policy: *"WeFly può guadagnare una commissione dagli acquisti effettuati tramite i nostri link partner senza costi aggiuntivi per te."*
- Non fare click-farming / self-refer — è motivo di ban permanente.
