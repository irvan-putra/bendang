// Country names shown on foreign land in the real-history era (up to 31 Dec 2023), all three views.
// [name, lon, lat, rank]: a point on the land, rank 1 = shown first when two names collide.
// The land outlines carry no country borders or names, so each point is placed by hand (unverified).
// Not used in the fictional era, where foreign powers stay unnamed.
const COUNTRY_LABELS = [
  ["China", 103.0, 34.5, 1], ["India", 78.5, 22.0, 1], ["Australia", 134.0, -25.5, 1, [[134.0, -13.0], [131.0, -12.0], [140.0, -17.5]]],
  ["Mongolia", 103.5, 46.8, 2], ["Myanmar", 96.0, 21.0, 2], ["Thailand", 100.6, 14.2, 2],
  ["Vietnam", 106.3, 15.8, 2], ["Laos", 102.6, 19.3, 3, [[103.5, 18.0], [105.0, 17.5], [104.0, 16.5], [105.6, 15.2], [105.8, 14.2]]], ["Cambodia", 104.9, 12.7, 3],
  ["Malaysia", 101.8, 4.0, 2, [[102.5, 3.2], [102.0, 5.5]]], ["Philippines", 122.5, 12.5, 2], ["Papua New Guinea", 146.8, -6.6, 2, [[142.5, -6.0], [141.0, -5.0]]],
  ["Timor-Leste", 126.3, -8.6, 3], ["Bangladesh", 90.0, 24.0, 3], ["Nepal", 84.0, 28.2, 3],
  ["Bhutan", 90.4, 27.4, 3], ["Sri Lanka", 80.7, 7.6, 3], ["Taiwan", 121.0, 23.7, 3],
  ["Japan", 138.5, 36.5, 2], ["South Korea", 128.0, 36.4, 3], ["North Korea", 127.2, 40.2, 3],
  ["Brunei", 114.6, 4.5, 3], ["Singapore", 103.8, 1.35, 3, [[104.6, 0.8], [105.2, 0.3], [104.4, -0.4]]], ["Solomon Islands", 160.0, -9.0, 3],
  ["Vanuatu", 167.0, -15.5, 3], ["New Zealand", 172.0, -41.5, 2], ["Fiji", 178.0, -17.8, 3],
  ["Pakistan", 69.5, 30.0, 2], ["Kazakhstan", 68.0, 48.0, 2], ["Russia", 105.0, 62.0, 1],
  ["Afghanistan", 66.0, 34.0, 3], ["Iran", 54.0, 32.0, 2], ["Maldives", 73.5, 3.2, 3]
];
