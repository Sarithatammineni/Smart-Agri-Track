/**
 * States and union territories used by the profile and delivery-address forms.
 * Names follow the current official spellings; reverse geocoding services still return a few
 * older names, so aliases map those back to the canonical entry.
 */
export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
];

export const INDIAN_UNION_TERRITORIES = [
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi (NCT)",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
];

export const ALL_STATES_AND_UTS = [...INDIAN_STATES, ...INDIAN_UNION_TERRITORIES];

const ALIASES = {
  keralam: "Kerala",
  chattisgarh: "Chhattisgarh",
  orissa: "Odisha",
  pondicherry: "Puducherry",
  puducherry: "Puducherry",
  delhi: "Delhi (NCT)",
  "nct of delhi": "Delhi (NCT)",
  "new delhi": "Delhi (NCT)",
  "national capital territory of delhi": "Delhi (NCT)",
  "jammu & kashmir": "Jammu and Kashmir",
  "andaman & nicobar islands": "Andaman and Nicobar Islands",
  "andaman and nicobar": "Andaman and Nicobar Islands",
  uttaranchal: "Uttarakhand",
  "dadra and nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
  "daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
  telengana: "Telangana",
  bangalore: "Karnataka",
};

/** Returns the canonical state name for a value, or "" when it cannot be matched. */
export function canonicalState(value) {
  if (!value) return "";
  const raw = String(value).trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  if (ALIASES[lower]) return ALIASES[lower];

  const exact = ALL_STATES_AND_UTS.find((state) => state.toLowerCase() === lower);
  if (exact) return exact;

  // Labels such as "Guntur, Andhra Pradesh, IN" - take the longest state name they contain.
  const contained = ALL_STATES_AND_UTS.filter((state) => lower.includes(state.toLowerCase())).sort(
    (a, b) => b.length - a.length
  );
  if (contained.length) return contained[0];

  const aliased = Object.keys(ALIASES).find((alias) => alias.length > 3 && lower.includes(alias));
  return aliased ? ALIASES[aliased] : "";
}

/** Picks a state out of a reverse-geocoding result (state name, city name or full label). */
export function stateFromPlace(place) {
  if (!place) return "";
  return (
    canonicalState(place.state) ||
    canonicalState(place.principalSubdivision) ||
    canonicalState(place.label) ||
    ""
  );
}
