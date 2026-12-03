// bendang rules core: remainder being split. Pure move, no behavior change.
// bendang game core: data and rules, no DOM. Loaded by index.html and by tools/core_sim.js.
const UI = {version: "core", fit() {}, ensure() {}, started() {}, ended() {}, afterSkip() {}};
const KINGDOMS = [
  {name: "Srivijaya", region: "sumatra", year: 671, hex: 978, cap: "Palembang", color: "#7d5b06", note: "maritime kingdom, Sumatra",
   end: {y: 1377, text: "Srivijaya's long decline closes. Since the Chola raid of 1025 the thalassocracy faded as Melayu and the Javanese ports rose; in 1377 Majapahit sacks Palembang, and the strait trade passes to new harbours."},
   succ: [{y: 1377, name: "Majapahit", text: "Palembang passes under Majapahit; the line of rulers carries on under Majapahit's name."}],
   notes: [
    [dateT(960, 9, 29), "29 Sep 960: a Srivijayan embassy brings tribute to the new Song court, the first of a run of missions the Chinese records list down to 1095."],
    [dateT(1003, 10, 1), "1 Oct 1003: King Chulamanivarmadeva's embassy at the Song court asks a name and bells for the temple the realm built for the emperor's long life."],
    [dateT(1005, 1, 1), "1005: the Chola king Rajaraja I grants the village of Anaimangalam to the Buddhist monastery at Nagapattinam built by the Sailendra king of Srivijaya (the Larger Leiden plates)."],
    [dateT(1017, 5, 10), "10 May 1017: King Haji Samudrabhumi, king of Sumatra in the Chinese record, sends an embassy to the Song court."],
    [dateT(1025, 1, 1), "1025: the Chola king Rajendra I's fleet raids Srivijaya's ports, from Palembang to Kedah, and carries off King Sangrama Vijayatunggavarman (the Thanjavur inscriptions)."]],
   cities: ["Palembang", "Melayu", "Bangka", "Kedah", "Chaiya", "Tambralinga", "Barus", "Muara Takus", "Kota Cina"],
   sites: {"Palembang": 978, "Melayu": 825, "Barus": 212, "Muara Takus": 381, "Kota Cina": 179, "Bangka": 1106, Kedah: [100.45, 6.12], Chaiya: [99.18, 9.39], Tambralinga: [99.97, 8.43]}},
  {name: "Medang", region: "java", year: 732, hex: 1445, cap: "Medang", color: "#8a3b12", lab: [0, 3.4], note: "Medang, the older Mataram kingdom of Java (before the sultanate of the same name)",
   end: {y: 1042, text: "1042: Airlangga divides the realm between his heirs into Janggala and Panjalu (Kediri). The single Medang kingdom ends; the Javanese line of rulers carries on through Kediri."},
   succ: [{y: 1042, name: "Kediri", text: "The line of rulers carries on as Kediri, the southern half of Airlangga's divided realm."}, {y: 1222, name: "Singhasari", text: "1222: Ken Arok of Singhasari takes Kediri; the line of rulers carries on as Singhasari."}, {y: 1293, name: "Majapahit", text: "1293: Raden Wijaya, a prince of the Singhasari dynasty, founds Majapahit after the Mongol landing; the line of rulers carries on as Majapahit."}, {y: 1527, name: "Demak", text: "The coastal ports carry the Javanese line of rulers on as Demak, the rising power of the north coast."}, {y: 1568, name: "Pajang", text: "The line of rulers carries on at Pajang, where Jaka Tingkir rules as Sultan Hadiwijaya."}, {y: 1586, name: "Mataram Sultanate", text: "The line of rulers carries on as the Mataram Sultanate, which rises from Pajang's former vassal."}, {y: 1755, name: "Surakarta and Yogyakarta", text: "The line of rulers carries on as Surakarta and Yogyakarta."}],
   notes: [
    [dateT(929, 1, 1), "~929: Mpu Sindok moves the royal centre from Central to East Java; his dynasty's copper-plate charters follow from the east."],
    [dateT(1016, 1, 1), "1016-1017: the court is destroyed, the pralaya that Airlangga's Pucangan inscription later recalls; Airlangga escapes and will rebuild the realm."],
    [dateT(1945, 8, 19), "19 Aug 1945: the President confirms the Sultan of Yogyakarta and Paku Alam VIII in their seats."],
    [dateT(1945, 9, 5), "5 Sep 1945: the Sultan and Paku Alam VIII declare their lands special regions of the Republic."],
    [dateT(1949, 6, 30), "1949: Dutch troops withdraw from Yogyakarta by mid-year."],
    [dateT(1949, 12, 27), "27 Dec 1949: sovereignty is transferred, and Yogyakarta's years as the Republic's capital end."],
    [dateT(1950, 3, 31), "March 1950: Act 3 of 1950 of the Republic of Indonesia forms the Special Region of Yogyakarta as a province."],
    [dateT(2012, 12, 31), "2012: Act 13 of 2012, an Act of Parliament, sets out Yogyakarta's special status, resting on the Sultanate's and Pakualaman's part in the Republic's founding."]],
   cities: ["Medang", "Tamwlang", "Watugaluh", "Wwatan", "Hujung Galuh", "Poh Pitu"],
   sites: {"Medang": 1445, "Tamwlang": 1444, "Watugaluh": 1730, "Wwatan": 1395, "Hujung Galuh": 1823, "Poh Pitu": 1701}},
  {name: "Kutai", joinT: 1950.62, joinNote: "17 August 1950: the federal states dissolve into the unitary Republic of Indonesia, and the region joins the Republic. The modern era begins.", region: "kalimantan", year: 400, hex: 2566, cap: "Muara Kaman", color: "#1d4e89", note: "oldest known kingdom, Kalimantan",
   end: {y: 1635, text: "The yupa inscriptions fall silent after Mulawarman's century, and the middle centuries leave no record. The chronicle tradition, the Salasilah Kutai written in 1849, tells that in 1635 Kutai Kartanegara under Aji Pangeran Sinum Panji Mendapa conquers the Martapura kingdom at Muara Kaman; the old line ends."},
   succ: [{y: 1635, name: "Kutai Kartanegara", text: "The conquerors' line of rulers carries on as Kutai Kartanegara, the new Kutai nearer the river's mouth."}],
   notes: [[dateT(2024, 8, 1), "2024: the new capital's zone opens to the government."]],
   cities: ["Muara Kaman", "Kutai Lama", "Pemarangan", "Tepian Pandan", "Samarenda", "Muara Badak"],
   sites: {"Muara Kaman": 2566, "Kutai Lama": 2658, "Pemarangan": 2628, "Tepian Pandan": 2627, "Samarenda": 2687, "Muara Badak": 2686}},
  {name: "Majapahit", nostart: true, region: "java", year: 1293, hex: 1761, cap: "Wilwatikta", color: "#b03a24", lab: [0, 2.8],
   end: {y: 1527, text: "Decades of succession wars drain Majapahit, and the coastal ports go over to Demak; by about 1527 the last court leaves Wilwatikta. The old empire's line of rulers passes to the coast, where Demak rises."},
   succ: [{y: 1527, name: "Demak", text: "The coastal ports carry the Javanese line of rulers on as Demak, the rising power of the north coast."}],
   notes: [
    [dateT(1393, 4, 2), "2 Apr 1393: an embassy from Java reaches the Ming court; the Ming Veritable Records record Javanese missions from 1369 onward."],
    [dateT(1405, 7, 11), "11 Jul 1405: Admiral Zheng He's first treasure fleet sails from China; the fleets call at Java's ports on their voyages until 1433."],
    [dateT(1359, 1, 1), "1359: King Hayam Wuruk's royal progress through the eastern districts is sung in the Nagarakertagama."],
    [dateT(1478, 1, 1), "1478: the chronogram sirna ilang kertaning bumi marks a rupture in Majapahit's court; the power centres shift."]],
   note: "the great East Java empire, cap Wilwatikta (Trowulan), 13th-16th century",
   cities: ["Wilwatikta", "Daha", "Singhasari", "Tuban", "Gresik", "Blambangan"],
   sites: {"Wilwatikta": 1761, "Daha": 1701, "Singhasari": 1796, "Tuban": 1696, "Gresik": 1792, "Blambangan": 2077}},
  {name: "Bali", joinT: 1950.62, joinNote: "17 August 1950: the federal states dissolve into the unitary Republic of Indonesia, and the region joins the Republic. The modern era begins.", region: "bali", year: 914, hex: 2268, cap: "Bedulu", color: "#a61e4d", lab: [0, -2.2], note: "Warmadewa-era kingdom, Bali, contemporary with Medang",
   end: {y: 1908, text: "1908: Dutch columns reach Klungkung, and the raja and his court walk out in the puputan. The old Balinese kingdoms end; the island passes under colonial rule."},
   notes: [
    [1365, "1365: the Nagarakrtagama lists Lombok's chief realms, Lombok Mirah and Sasak Adhi, within Majapahit's sphere, as it lists Bali."],
    [1616, "1616 and 1624: Gelgel's forces cross the Lombok Strait to strike at the Sasak kingdom of Selaparang; Lombok fights them off."],
    [dateT(1645, 5, 22), "22 May 1645: Gelgel retakes Selaparang and Langko on Lombok after their rebellion; a VOC letter of 18 January 1646 reports Sasak prisoners taken to Bali."],
    [1667, "1667-1686: Bali's internal wars free the Sasak kingdom of Selaparang from Gelgel, and its navy turns VOC ships away from its roads."],
    [1740, "1740: Karangasem's Balinese forces take Selaparang; the Sasak kingdom falls, and Lombok comes under a Balinese line of rulers."],
    [1838, "1838-1839: civil war on Lombok between the Karangasem dynasties of Mataram and Singasari; Mataram wins and rules the whole island."],
    [1894, "1894: the Dutch Lombok expedition breaks Mataram's resistance at Cakranegara; Lombok passes under Dutch colonial rule."]],
   succ: [{y: 1343, name: "Gelgel", mid: true, text: "1343: Majapahit's forces take Bali; the fallen Bedahulu dynasty gives way to a new dynasty under Majapahit's suzerainty - seated at Samprangan first, later at Gelgel (chronicle tradition). The line of rulers carries on as Gelgel."}],
   cities: ["Bedulu", "Tampaksiring", "Sembiran", "Julah"],
   sites: {"Bedulu": 2268, "Tampaksiring": 2305, "Sembiran": 2267, "Julah": 2230}},
  {name: "Gowa", joinT: 1950.62, joinNote: "17 August 1950: the federal states dissolve into the unitary Republic of Indonesia, and the region joins the Republic. The modern era begins.", region: "sulawesi", year: 1300, hex: 2822, cap: "Gowa", color: "#0f7b6c", lab: [0, -2.2], note: "Makassar twin kingdom of Gowa-Tallo, Sulawesi, medieval era",
   end: {y: 1669, text: "1669: the Makassar War closes. Sultan Hasanuddin abdicates under the Bungaya settlement, and the Company holds Makassar's trade."},
   notes: [
    [dateT(1750, 1, 1), "~1750: Makassan trepang fleets are sailing to Marege', the northern Australian coast; the trade runs until the Australian ban of 1906-1907."],
    [dateT(1605, 1, 1), "~1605: the rulers of Gowa and Talloq take Islam - Gowa's karaeng becomes Sultan Alauddin; Makassar becomes a sultanate."],
    [1515, "~1515: Tomé Pires's Suma Oriental describes Bima on eastern Sumbawa: a land of fine horses, trading cloth, sappanwood and slaves."],
    [1541, "1541: Makassarese from Gowa take Larantuka on eastern Flores, reaching for the sandalwood trade."],
    [1561, "1561: Dominican friars begin their mission on Solor; the Portuguese presence in the eastern islands takes root."],
    [1613, "1613: the Dutch seize the Solor fortress; the friars and the Portuguese traders cross to Larantuka, which becomes the Portuguese centre of the southeast islands."],
    [1620, "1620: the ruler of Bima takes Islam and reigns as Sultan Abdul Kahir; the kingdom becomes a sultanate."],
    [1640, "1640: the Larantuqueiros settle at Lifau on Timor's coast, reaching for the island's sandalwood."],
    [1641, "1641: Gowa's fleet burns Larantuka over the sandalwood trade; when Malacca falls to the Dutch the same year, Portuguese families sail east and settle Wureh and Konga, and the three towns grow into one federation."],
    [1665, "~1665: Raja Ola Adobala of Larantuka is baptized as Dom Francisco, and the crown's staff is yielded to the statue of the rosary queen; Larantuka stands as a Catholic kingdom."],
    [1749, "1749: at Penfui near Kupang the Topasses' power on Timor breaks against the Dutch."],
    [1859, "1859: Portugal sells its rights over Larantuka to the Netherlands; the treaty keeps the towns Catholic."],
    [1908, "1908: Bima passes under Dutch colonial rule; the sultanate remains self-ruling until the young republic dissolves it in 1958."],
    [1962, "1962: the young republic makes Larantuka a district."]],
   cities: ["Gowa", "Tallo", "Maros", "Bone"],
   sites: {"Gowa": 2822, "Tallo": 2821, "Maros": 2847, "Bone": 2970}},
  {name: "Ternate & Tidore", joinT: 1950.62, joinNote: "17 August 1950: the federal states dissolve into the unitary Republic of Indonesia, and the region joins the Republic. The modern era begins.", region: "maluku", year: 1257, hex: 3380, cap: "Ternate", caps: ["Ternate", "Tidore"], color: "#6a3d9a", note: "two rival clove sultanates sharing the Moluccan spice islands, medieval era",
   end: {y: 1683, text: "1663: the Company draws Tidore into its sphere; 1683: Ternate signs a treaty and becomes its vassal. The independent clove trade of the twin sultanates ends."},
   notes: [
    [1325, "Tradition holds that in the 1320s the kings of Maluku meet on Moti Island and bind their realms into one brotherhood, the Jazirat al-Muluk, with Jailolo named first among them."],
    [dateT(1495, 1, 1), "~1490s: Tidore's ninth king, Sultan Jamaluddin, makes Islam the state religion; by tradition his reach extends to Gebe and the forest products of the Raja Ampat islands."],
    [dateT(1512, 1, 1), "1512: the Portuguese, newly arrived in the Moluccas, are taken in by Sultan Bayan Sirrullah of Ternate, who sees in them a powerful friend; work on their Ternate fortress begins in 1522."],
    [dateT(1521, 11, 8), "November 1521: the survivors of the Magellan expedition anchor at Tidore and load cloves; Pigafetta's account brings the clove islands into Europe's record. Tidore looks to Spain, as Ternate has to Portugal since 1512: the old rivalry now has European backers on both sides."],
    [1570, "1570: the Portuguese murder Sultan Hairun of Ternate; his son Baabullah swears to drive them from the clove islands."],
    [dateT(1606, 1, 1), "1606: a Spanish fleet from Manila takes Ternate's fortress and carries Sultan Said Berkat into exile in Manila."],
    [dateT(1607, 1, 1), "1607: the Dutch return to Ternate and build Fort Malayo with Ternatan help; the clove islands now split between Spain with Tidore and the Dutch with Ternate."],
    [dateT(1575, 1, 1), "1575: Sultan Babullah's men take the Portuguese fortress on Ternate; the Portuguese withdraw to Tidore and Ambon."],
    [dateT(1824, 5, 27), "27 May 1824: the Netherlands and Tidore sign a treaty binding the sultanate's outer tributaries to colonial consent."],
    [dateT(1901, 1, 1), "1901: the sultan cedes South New Guinea to the Netherlands; Tidore's old eastern sphere slips away."]],
   cities: ["Ternate", "Tidore", "Jailolo", "Bacan", "Waigeo"],
   sites: {"Ternate": 3380, "Tidore": 3387, "Jailolo": 3379, "Bacan": 3389, "Waigeo": 3500}},
  {name: "Pasai", region: "sumatra", year: 1267, hex: 84, cap: "Pasai", color: "#2e5e4e", lab: [-4.4, 0.6],
   end: {y: 1524, text: "1524: Aceh takes Pasai; the first sultanate's port passes under Acehnese rule."},
   succ: [{y: 1524, name: "Aceh", text: "The line of rulers carries on under Aceh, the rising power of the northern strait."}],
   notes: [
    [dateT(1282, 1, 1), "1282: envoys from Pasai-Samudra appear in the Yuan record, early Muslims from the islands at the Chinese court."],
    [dateT(1292, 1, 1), "1292: Marco Polo calls at the Perlak and Samudra coast on his homeward voyage, the first European account of these ports."],
    [dateT(1402, 10, 3), "3 Oct 1402: the Ming Veritable Records begin a run of Samudra tribute entries that continues past 1486."],
    [dateT(1297, 1, 1), "1297: Sultan Malik al-Saleh dies; his tombstone at Samudra is among the oldest dated Muslim royal epitaphs in the islands."],
    [dateT(1345, 6, 1), "~1345: Ibn Battuta visits Samudra under Sultan al-Malik az-Zahir and describes its court, scholars and ships."],
    [dateT(1950, 1, 1), "1 Jan 1950: Aceh is set up as a province of the Republic."],
    [dateT(1999, 12, 31), "1999: Act 44 of 1999, an Act of Parliament, gives Aceh special status."],
    [dateT(2001, 12, 31), "2001: Act 18 of 2001, an Act of Parliament, gives Aceh special autonomy."],
    [dateT(2006, 12, 31), "2006: Act 11 of 2006, an Act of Parliament, sets out the Governing of Aceh."]],
   note: "Samudera Pasai, the first Islamic sultanate of the archipelago (13th century), on the Aceh coast",
   cities: ["Pasai", "Perlak", "Lamuri", "Pedir"],
   sites: {"Pasai": 84, "Perlak": 98, "Lamuri": 0, "Pedir": 20}},
  {name: "Pajajaran", region: "java", year: 1482, hex: 1153, cap: "Pakuan", color: "#5d4037", lab: [-4.2, 0.6], note: "Sunda kingdom at Pakuan, West Java, under Sri Baduga Maharaja",
   end: {y: 1579, text: "1579: after years of Banten campaigns, Pakuan falls. The Sunda kingdom ends; its ports and people pass under Banten."},
   succ: [{y: 1579, name: "Banten", text: "The line of rulers carries on under Banten, the sultanate that took Pakuan and the western ports."}],
   notes: [
    [dateT(1522, 8, 21), "~1522: Sunda's envoys make a treaty with the Portuguese, hoping for a fortress at the Ciliwung's mouth; the padrao is raised, but the fortress is never built."],
    [dateT(1619, 1, 1), "1619: Governor-General Jan Pieterszoon Coen takes Jayakarta for the Dutch; the port is renamed Batavia."],
    [dateT(1961, 12, 31), "1961: Presidential Decree 2 of 1961 makes Jakarta a special capital region."],
    [dateT(2007, 12, 31), "2007: Act 29 of 2007, an Act of Parliament, sets out Jakarta as the capital of the Republic."]],
   cities: ["Pakuan", "Sunda Kelapa", "Banten Girang", "Cirebon"],
   sites: {"Pakuan": 1153, "Sunda Kelapa": 1151, "Banten Girang": [106.15, -6.03], "Cirebon": [108.56, -6.73]}},
  {name: "Raja Ampat", region: "papua", joinT: 1963.33, joinNote: "1 May 1963: administration passes from the United Nations temporary authority to Indonesia under the New York Agreement. The modern era begins; the Act of Free Choice of 1969 later confirms integration, a process historians note as contested.", year: 1500, hex: 3500, cap: "Waigeo", color: "#647d1e", lab: [0, 3.4],
   note: "the Four Kings of Waigeo, Misool, Salawati and Batanta - coastal rajas in Tidore's spice network; Papua has no large documented kingdom, so they stand in honestly",
   end: {y: 1911, text: "There is no single end date for the Four Kings' islands: Tidore's old suzerainty lapses by stages. The Dutch bind Tidore by treaty from 1824, the sultan cedes South New Guinea in 1901, and in 1911 the Raja Ampat Islands pass to the Residency of the Moluccas at Ambon. The line passes under colonial rule."},
   cities: ["Waigeo", "Misool", "Salawati", "Batanta"],
   sites: {"Waigeo": 3500, "Misool": 3482, "Salawati": 3507, "Batanta": 3495},
   notes: [
    [1526, "~1526: the Portuguese captain Jorge de Menezes may be the first to record the islands; a modern paper reads the sources this way, and the date is approximate."],
    [1660, "1660: a contract between the Company and Tidore lists Papua's islands as under the sultan's authority; a modern paper, citing Swadling, says that authority was largely symbolic."],
    [dateT(1828, 8, 24), "24 Aug 1828: the Dutch hoist their flag at Fort Du Bus on Triton Bay and claim western New Guinea; local chiefs, the sendawan of Namatota among them, proclaim loyalty to the Netherlands. The lonely post is abandoned by 1835."],
    [1878, "1878: war splits the Onin coast kingdoms - Rumbati against Fatagar and Atiati; the two beaten courts move their seats, Fatagar's to Merapi, east of today's Fakfak town."],
    [dateT(1898, 2, 5), "5 Feb 1898: by decree the Dutch form two New Guinea divisions, with the first government posts at Manokwari and Fakfak; in these years the smaller Onin kingdoms - Sekar, Patipi, Wertuar, Arguni - win recognition as kingdoms of their own, out from under Rumbati."],
    [dateT(1902, 2, 12), "12 Feb 1902: the Dutch found Merauke near the British New Guinea border, the first post in the far south; east of the Bird's Head the record names no kingdoms, its peoples living in clan and tribal lands."]
   ]},
  {name: "Aceh", nostart: true, region: "sumatra", year: 1514, hex: 0, cap: "Kutaraja", color: "#1b5e20", note: "pepper sultanate of the northern strait, Sumatra",
   end: {y: 1904, text: "1903-1904: Sultan Muhammad Daud Syah submits to the Dutch after three decades of war. The sultanate's authority breaks, though resistance carries on in the hills to 1914."},
   notes: [
    [dateT(1524, 1, 1), "1524: Sultan Ali Mughayat Syah takes Pasai; Aceh holds the northern strait."],
    [dateT(1607, 1, 1), "1607: Iskandar Muda takes the throne; under him Aceh's power reaches its height across the strait."]],
   cities: ["Kutaraja", "Pedir", "Daya", "Pasai", "Lamuri"],
   sites: {"Kutaraja": 0, "Pedir": [95.96, 5.38], "Daya": [95.42, 4.87], "Pasai": [97.15, 5.18], "Lamuri": [95.42, 5.60]}},
  {name: "Singhasari", nostart: true, region: "java", year: 1222, hex: 1826, cap: "Singhasari", color: "#3f51b5", note: "Ken Arok's kingdom at Tumapel, East Java, 13th century",
   end: {y: 1292, text: "1292: Jayakatwang of Kediri strikes; Kertanegara falls and Singhasari collapses. A prince of the dynasty, Raden Wijaya, survives in the east."},
   succ: [{y: 1293, name: "Majapahit", text: "1293: Raden Wijaya turns the Mongol landing against Jayakatwang and founds Majapahit; the line of rulers carries on as Majapahit."}],
   notes: [
    [dateT(1275, 1, 1), "1275: Kertanegara sends the Pamalayu expedition across the strait toward Melayu in Sumatra."],
    [dateT(1284, 1, 1), "1284: Singhasari's reach extends to Bali."],
    [dateT(1293, 3, 1), "1293: a Yuan fleet lands at Tuban to punish Kertanegara, and finds Singhasari already fallen."]],
   cities: ["Singhasari", "Tumapel", "Ganter", "Tuban"],
   sites: {"Singhasari": 1826, "Tumapel": 1826, "Ganter": [112.75, -8.0], "Tuban": 1696}},
  {name: "Demak", nostart: true, region: "java", year: 1478, hex: 1468, cap: "Demak", color: "#455a64", note: "first sultanate of Java, on the north coast",
   end: {y: 1546, text: "1546: Sultan Trenggana dies on campaign in the east. Succession strife follows; within a generation the court's center shifts inland to Pajang."},
   succ: [{y: 1568, name: "Pajang", text: "The line of rulers carries on at Pajang, where Jaka Tingkir rules as Sultan Hadiwijaya."}],
   notes: [
    [dateT(1511, 8, 24), "1511: the Portuguese take Malacca; the Muslim trade of the strait looks to the Javanese and Acehnese ports."],
    [dateT(1521, 1, 1), "1521: Pati Unus, Sabrang Lor, leads Demak's fleet against the Portuguese in Malacca and falls."],
    [dateT(1527, 6, 22), "1527: Demak's forces take Sunda Kelapa from Sunda; the port is renamed Jayakarta."]],
   cities: ["Demak", "Jepara", "Semarang", "Tuban"],
   sites: {"Demak": 1468, "Jepara": 1466, "Semarang": [110.42, -6.97], "Tuban": 1696}},
  {name: "Pajang", nostart: true, region: "java", year: 1568, hex: 1500, cap: "Pajang", color: "#6d4c41", note: "inland sultanate of Java, carrying Demak's line of rulers",
   end: {y: 1586, text: "1586: the Mataram Sultanate, once Pajang's vassal, takes over under Panembahan Senapati; Pajang's kingdom ends."},
   succ: [{y: 1586, name: "Mataram Sultanate", text: "The line of rulers carries on as the Mataram Sultanate, which rises from Pajang's former vassal."}],
   notes: [],
   cities: ["Pajang"],
   sites: {"Pajang": 1500}},
  {name: "Mataram Sultanate", nostart: true, region: "java", year: 1586, hex: 1422, cap: "Kota Gede", color: "#7b1fa2", note: "The Islamic Mataram Sultanate, 1584 to 1755. Not the older Mataram of Medang.",
   end: {y: 1755, text: "13 Feb 1755: the Treaty of Giyanti divides the Mataram Sultanate into the Surakarta Sunanate and the Yogyakarta Sultanate, with Pangeran Mangkubumi recognized as the Sultan of Yogyakarta."},
   succ: [{y: 1755, name: "Surakarta and Yogyakarta", text: "The line of rulers carries on as Surakarta and Yogyakarta."}],
   notes: [
    [dateT(1613, 1, 1), "1613 to 1645: the reign of Sultan Agung, when the Mataram Sultanate reaches its greatest extent."]],
   cities: ["Kota Gede"],
   sites: {"Kota Gede": 1422}},
];
function worldInfo(K, settleT, offT, voy) {
  const o = G.cities.length && G.cities[0].hex != null ? hexLL(G.cities[0].hex) : null;
  if (!o) return null;
  const dests = [], stLL = nm => { const st = K.sites[nm]; return Array.isArray(st) ? st : (st != null ? hexLL(st) : null); };
  for (const nm of [settleT, offT]) if (nm) { const ll = stLL(nm); if (ll) dests.push({n: nm, ll}); }
  for (const v of voy) if (v.to) dests.push({n: v.to[0], ll: [v.to[1], v.to[2]], noLine: !!v.routes});
  const routes = voy.flatMap(v => v.routes || []).map(r => ({n: r.n, col: r.col, pts: r.pts.map(q => q[0] === null ? [o[0], o[1]] : q)}));
  return {from: {n: (K.caps && G.cities.length > 1) ? K.name : G.cities[0].name, ll: o}, dests, routes};
}
// Twin-seat realms (caps): expeditions leave from each seat in turn, so neither harbor comes first.
function nextSeat() {
  const cs = G.cities.filter(c => c.hex != null);
  if (!cs.length) return G.cities[0];
  G.seatN = ((G.seatN == null ? -1 : G.seatN) + 1) % cs.length;
  return cs[G.seatN];
}
function nextTarget() {
  const K = KINGDOMS[G.k];
  const used = G.cities.map(c => c.name).concat(G.units.map(u => u.target));
  for (const nm of K.cities) if (!used.includes(nm) && K.sites[nm] != null && !Array.isArray(K.sites[nm])) return nm;
  return null;
}
function nextOffmap() {
  const K = KINGDOMS[G.k];
  const used = G.cities.map(c => c.name).concat(G.units.map(u => u.target));
  for (const nm of K.cities) if (!used.includes(nm) && (K.sites[nm] == null || Array.isArray(K.sites[nm]))) return nm;
  return null;
}
