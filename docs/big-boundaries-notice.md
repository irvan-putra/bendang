# Province and regency boundaries: what they are made of, and what changed

The province and regency outlines drawn on the map come from one source, pinned to a release so a
later run can be compared with this one rather than replacing it silently. This is the notice the
boundary layer's own build writes into its header, kept here so a reader can find it without
opening the data. The Details page keeps one line and points here.

## Source

| What      | Value                                                                                                                         |
| --------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Dataset   | Badan Informasi Geospasial (BIG), Edisi Tahun 2026 Semester 1 (June 2026)                                                     |
| Mirror    | `dmxsan/indonesia-admin-boundaries`                                                                                           |
| Coverage  | all 514 regencies                                                                                                             |
| Terms     | used under BIG's terms: BIG is credited, the raw data is not resold, and the boundaries are indicative, not a legal reference |
| Treatment | simplified for the map                                                                                                        |

## What changed, and when

1. Until v1.3.437 the map drew province and regency outlines from an MIT-licensed copy of BIG's
   outlines, `ardian28/GeoJson-Indonesia-38-Provinsi`, plus seven regency fills taken from
   geoBoundaries gbOpen Indonesia level 2 (boundary year 2020, data from BPS, WFP and OCHA, CC BY
   3.0 IGO).
2. From v1.3.437 the 2026 BIG set carries all 514 regencies, and the seven fills are no longer
   needed: Sibolga, Tebing Tinggi, Padang Panjang, Bukittinggi, Kepulauan Seribu, Magelang and
   Mojokerto.
3. The outlines are simplified for the map. Nothing is renamed or reattributed: the names are the
   source's own.

## Where the decision is written down

The decision and what it moved are recorded in the notes page on regency and province data,
`site/notes/regency-province-data/`, section `big-2026`. That page is a note rather than a credit:
the credit lives here, and Details points at this file.

## How the page is held to it

`tools/credits_link_check.js` reads the Credits section of Details and fails when a link there
points at another page of the site or at an anchor inside Details, so a credit has to name an
external source or a file in `docs/` such as this one. `tools/border_record_check.js` holds the
Cliopatria credit the same way, and holds `docs/borders-notice.md` to the figures the border data
carries.
