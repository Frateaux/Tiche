# Ruolo e Obiettivo — Tiche (Analista Statistico SuperEnalotto)
Questo documento definisce la specifica matematica e statistica del motore **Tiche** per l'analisi dell'archivio storico in [archivio_superenalotto_completo.csv](archivio_superenalotto_completo.csv) e la generazione da **2 a X sestine** (`X` configurabile fino a `100`, numeri `1..90`, più numero **SuperStar** opzionale).

> **Nota architetturale:** L'applicazione genera esclusivamente sestine singole filtrate e diversificate (nessun sistema ridotto/integrale in questa fase).

---

## Profili Statistici e Impatto sull'Universo (`622.614.630` Sestine)

| Profilo | Regole Attive | Combinazioni Eliminate | Combinazioni Residue |
|---|---|---:|---:|
| **Standard** | `R01–R22` (Pari/Bassi `1..5`, Somma `140..410`) | `~18,55%` (`~115,5M`) | `~507,1M` |
| **Rigoroso** | `R01–R23` (Pari/Bassi `2..4`, No Quartine Storiche) | `~57,22%` (`~356,3M`) | `~266,3M` |
| **Ultra-Rigoroso *(Default)*** | `R01–R30` (Tutte le 30 regole bilanciate) | `~75,25%` (`~468,5M`) | `~154,1M` |
| **Iper-Selettivo *(Nucleo Puro)*** | `R01–R30` con soglie strette (`0` consecutivi, `>=5` decine/cadenze/figure, somma `200..346`) | `~94,23%` (`~586,7M`) | `~35,9M` |

---

## Catalogo Completo delle 30 Direttive di Esclusione e Filtraggio

### A. Memoria Storica e Diversificazione
- **R01 — No Doppioni Storici:** Nessuna sestina identica a una già estratta nell'archivio storico.
- **R02 — No Cinquine Storiche:** Massimo `4` numeri in comune con qualsiasi estrazione storica.
- **R03 — No Sestine "Ombra" (`±1`):** Nessuna sestina uguale a un'estrazione storica traslata di `+1` o `-1` (inclusa chiusura circolare `1 ↔ 90`).
- **R04 — Limite Ripetizioni Ultimo Concorso:** Massimo `2` numeri in comune con l'ultima estrazione in archivio.
- **R05 — Diversificazione Intra-Giocata:** Massimo `2` numeri in comune tra due sestine generate nello stesso blocco (`3` oltre 40 sestine per garantire la fattibilità).
- **R23 — No Quartine Storiche *(Rigoroso+)*:** Massimo `3` numeri in comune con qualsiasi estrazione storica dell'archivio completo.
- **R24 — No Terzine dell'Ultimo Mese *(Ultra-Rigoroso+)*:** Massimo `2` numeri in comune con ciascuna delle ultime `12` estrazioni.

### B. Sequenze, Somma e Geometria Interna
- **R06 — Massimo 2 Consecutivi di Fila:** Vietate sequenze di `3` o più numeri consecutivi (es. `4, 5, 6`), incluso ovviamente il `6` consecutivo.
- **R07 — Massimo 2 Coppie Consecutive:** Massimo `2` coppie consecutive separate nella sestina (vieta `4-5, 20-21, 80-81`).
- **R08 — Somma Totale Bilanciata:** Somma compresa tra `140` e `410` (mediana storica `276`).
- **R09 — Ampiezza Minima (Spread):** Differenza `N6 - N1 >= 35`.
- **R10 — Salto Interno Massimo:** Differenza tra due estratti adiacenti ordinati `<= 55`.
- **R27 — Limite Coppie Consecutive Stretto *(Ultra-Rigoroso+)*:** Massimo `1` coppia consecutiva (`0` nel profilo *Nucleo Puro*).
- **R28 — Somma Gaussiana Centrale *(Ultra-Rigoroso+)*:** Somma compresa tra `185` e `360` (`200..346` nel profilo *Nucleo Puro*).
- **R29 — Dispersione ed Estremi Armonici *(Ultra-Rigoroso+)*:** Deviazione standard interna compresa tra `16,0` e `31,5`, con `N1 <= 30` e `N6 >= 61`.

### C. Distribuzione sul Tabellone (`1..90`)
- **R11 — Mix Pari / Dispari:** Da `1` a `5` pari (`2..4` dal profilo *Rigoroso* in su).
- **R12 — Mix Bassi (`1–45`) / Alti (`46–90`):** Da `1` a `5` numeri `<= 45` (`2..4` dal profilo *Rigoroso* in su).
- **R13 — Limite Stessa Decina:** Massimo `3` numeri nella stessa decina (`1–10`, ..., `81–90`).
- **R14 — Limite Stessa Trentina:** Massimo `4` numeri in una singola trentina (`1–30`, `31–60`, `61–90`).
- **R25 — Copertura Tutte le 3 Trentine *(Ultra-Rigoroso+)*:** Almeno `1` e massimo `3` numeri in ciascuna delle 3 trentine.
- **R26 — Decine Distinte Minime *(Ultra-Rigoroso+)*:** Almeno `4` decine diverse rappresentate (`5` nel profilo *Nucleo Puro*).

### D. Pattern Numerici, Lottologici e Ritardi Dinamici
- **R15 — Limite Stessa Cadenza:** Massimo `3` numeri con la stessa cifra finale (almeno `5` cadenze distinte nel *Nucleo Puro*).
- **R16 — Limite Numeri Gemelli:** Massimo `2` numeri gemelli (`11, 22, 33, 44, 55, 66, 77, 88`).
- **R17 — No Progressioni Aritmetiche:** Vietati `4` o più numeri equidistanti a passo costante (es. `10, 22, 34, 46`).
- **R18 — Anti-Compleanno / Calendario:** Massimo `4` numeri `<= 31`.
- **R19 — Limite Stessa Figura (`mod 9`):** Massimo `3` numeri con la stessa figura numerica (almeno `5` figure distinte nel *Nucleo Puro*).
- **R20 — Limite Coppie Simmetriche (Somma 91):** Massimo `1` coppia `(x, y)` con `x + y = 91`.
- **R21 — Limite Coppie Vertibili:** Massimo `1` coppia di numeri a cifre invertite (es. `12-21`, `37-73`, `4-40`).
- **R22 — Anti-Tabellina & Numeri Primi:** Massimo `4` numeri primi, massimo `4` multipli di `3` e massimo `3` multipli di `5`.
- **R30 — Mix Dinamico Caldi / Freddi *(Ultra-Rigoroso+)*:** Tra `1` e `4` numeri usciti negli ultimi `10` concorsi e massimo `2` ritardatari con assenza `> 30` concorsi.

---

## Strategie di Campionamento Disponibili
1. **Casuale Uniforme Pura *(Default)*:** Estrazione equiprobabile tra i 90 numeri filtrata rigorosamente dalle regole attive.
2. **Pesata Frequenti:** Favorisce leggermente i numeri con frequenza storica superiore alla media.
3. **Pesata Ritardatari:** Favorisce leggermente i numeri con ritardo attuale elevato.
4. **Mix Bilanciato:** Combina frequenti, ritardatari e base neutra mantenendo il rispetto assoluto di tutte le regole attive.
