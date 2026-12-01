import { ALL_STATES_AND_UTS, INDIAN_STATES, INDIAN_UNION_TERRITORIES } from "../data/india";

/**
 * State / union-territory picker for India. A known value that is not in the list (for example a
 * legacy free-text entry) is kept as an option so editing an old record does not silently lose it.
 */
export default function StateSelect({ id, value, onChange, required = false, label = "State" }) {
  const known = ALL_STATES_AND_UTS.includes(value);
  const hasLegacy = Boolean(value) && !known;

  return (
    <select
      id={id}
      value={value || ""}
      required={required}
      onChange={(event) => onChange(event.target.value)}
      aria-label={label}
    >
      <option value="">{required ? "Select a state or union territory" : "Not specified"}</option>
      <optgroup label="States">
        {INDIAN_STATES.map((state) => (
          <option key={state} value={state}>
            {state}
          </option>
        ))}
      </optgroup>
      <optgroup label="Union territories">
        {INDIAN_UNION_TERRITORIES.map((ut) => (
          <option key={ut} value={ut}>
            {ut}
          </option>
        ))}
      </optgroup>
      {hasLegacy && <option value={value}>{value}</option>}
    </select>
  );
}
