// Koolhydraten en cafeïne per gel, winkelprijs per stuk. Bron en peildatum: zie BRONNEN.md.
// prijs: null = geen Nederlandse prijs gevonden.
export const GELS = [
  { id: "maurten-100", naam: "Maurten Gel 100", kort: "Maurten", carbs: 25, cafeine: 0, prijs: 3.25, kleur: "#ffffff" },
  { id: "pf-30", naam: "Precision PF 30", kort: "PF 30", carbs: 30, cafeine: 0, prijs: 2.75, kleur: "#7fd6e8" },
  { id: "amacx-turbo", naam: "Amacx Turbo (zonder cafeïne)", kort: "Amacx", carbs: 40, cafeine: 0, prijs: 3.95, kleur: "#ff8a3d" },
  { id: "sis-go", naam: "SiS GO Isotonic", kort: "SiS GO", carbs: 22, cafeine: 0, prijs: null, kleur: "#9fdc7c" },
  { id: "maurten-caf", naam: "Maurten Gel 100 Caf 100", kort: "Maurten caf", carbs: 25, cafeine: 100, prijs: 3.95, kleur: "#c9b8ff" },
  { id: "pf-30-caf", naam: "Precision PF 30 Caffeine", kort: "PF 30 caf", carbs: 30, cafeine: 100, prijs: 3.3, kleur: "#ff9ec4" },
];

export const RACES = [
  { id: "cpc", naam: "CPC Loop Den Haag", datum: "2027-03-14", km: 21.1 },
  { id: "rotterdam", naam: "Marathon Rotterdam", datum: "2027-04-11", km: 42.2 },
];
