import { useEffect, useState } from "react";
import {
  apiError,
  changePassword,
  createAddress,
  createFarm,
  deleteAddress,
  deleteFarm,
  getProfile,
  reverseGeocode,
  updateAddress,
  updateFarm,
  updateMe,
} from "../api";
import { useAuth } from "../context/AuthContext";
import { useApp } from "../context/AppContext";
import StateSelect from "../components/StateSelect";
import { stateFromPlace } from "../data/india";

const BLANK_FARM = {
  name: "",
  village: "",
  district: "",
  state: "",
  areaAcres: "",
  soilType: "",
  preferredCrops: "",
  latitude: null,
  longitude: null,
  alertsEnabled: true,
};

const BLANK_ADDRESS = {
  label: "Home",
  recipientName: "",
  phone: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  pincode: "",
  isDefault: false,
};

export default function Profile() {
  const { user, setUser } = useAuth();
  const { showNotice } = useApp();

  const [account, setAccount] = useState({ name: "", phone: "" });
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "" });
  const [farms, setFarms] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [farmForm, setFarmForm] = useState(BLANK_FARM);
  const [editingFarm, setEditingFarm] = useState("");
  const [addressForm, setAddressForm] = useState(BLANK_ADDRESS);
  const [editingAddress, setEditingAddress] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [locating, setLocating] = useState(false);
  const [geoNote, setGeoNote] = useState("");

  const load = () =>
    getProfile()
      .then((data) => {
        setAccount({ name: data.user.name, phone: data.user.phone || "" });
        setFarms(data.farms);
        setAddresses(data.addresses);
      })
      .catch((err) => setError(apiError(err, "Could not load your profile.")));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (key, fn, successMessage) => {
    setError("");
    setBusy(key);
    try {
      await fn();
      if (successMessage) showNotice(successMessage);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy("");
    }
  };

  const saveAccount = (e) => {
    e.preventDefault();
    run(
      "account",
      async () => {
        const updated = await updateMe({ name: account.name, phone: account.phone });
        setUser(updated);
      },
      "Account details updated."
    );
  };

  const savePassword = (e) => {
    e.preventDefault();
    run(
      "password",
      async () => {
        const data = await changePassword(passwords);
        if (data.token) localStorage.setItem("token", data.token);
        setPasswords({ currentPassword: "", newPassword: "" });
      },
      "Password changed. Other sessions were signed out."
    );
  };

  /**
   * Turns coordinates into a state, district and village and fills only the fields the user has
   * not filled in yet. Reverse geocoding comes from the backend: OpenWeatherMap when a key is set,
   * otherwise the keyless BigDataCloud lookup.
   */
  const applyDetectedLocation = async (latitude, longitude, { silent = false } = {}) => {
    let place = null;
    try {
      const data = await reverseGeocode(latitude, longitude);
      place = data?.location || null;
    } catch {
      /* coordinates on their own are still worth saving */
    }

    const detectedState = stateFromPlace(place);
    const detectedDistrict = place?.district || "";
    const detectedVillage = place?.name || "";

    setFarmForm((prev) => ({
      ...prev,
      latitude,
      longitude,
      state: prev.state || detectedState,
      district: prev.district || detectedDistrict,
      village: prev.village || detectedVillage,
    }));

    if (detectedState) {
      const parts = [...new Set([detectedVillage, detectedDistrict, detectedState].filter(Boolean))];
      setGeoNote(`Detected ${parts.join(", ")}. Correct any field that is wrong.`);
    } else if (!silent) {
      setGeoNote("Coordinates saved, but the state could not be detected. Choose it from the dropdown.");
    }
  };

  const captureLocation = ({ silent = false } = {}) => {
    setError("");
    if (!navigator.geolocation) {
      if (!silent) setError("Your browser does not support location access.");
      return;
    }
    setGeoNote("");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        await applyDetectedLocation(position.coords.latitude, position.coords.longitude, { silent });
        setLocating(false);
      },
      () => {
        setLocating(false);
        if (!silent) {
          setError("Location permission was denied or unavailable. Pick your state from the dropdown instead.");
        }
      },
      { timeout: 10000, maximumAge: 300000 }
    );
  };

  // If the browser already holds location permission, fill the form without asking again.
  useEffect(() => {
    if (!navigator.geolocation || !navigator.permissions?.query) return;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((status) => {
        if (status.state === "granted") captureLocation({ silent: true });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveFarm = (e) => {
    e.preventDefault();
    const payload = {
      ...farmForm,
      areaAcres: farmForm.areaAcres === "" ? null : Number(farmForm.areaAcres),
      preferredCrops: farmForm.preferredCrops
        ? String(farmForm.preferredCrops).split(",").map((s) => s.trim()).filter(Boolean)
        : [],
    };
    run(
      "farm",
      async () => {
        if (editingFarm) await updateFarm(editingFarm, payload);
        else await createFarm(payload);
        setFarmForm(BLANK_FARM);
        setEditingFarm("");
        await load();
      },
      editingFarm ? "Farm updated." : "Farm added."
    );
  };

  const editFarm = (farm) => {
    setEditingFarm(farm.id);
    setFarmForm({
      name: farm.name,
      village: farm.village || "",
      district: farm.district || "",
      state: farm.state || "",
      areaAcres: farm.areaAcres ?? "",
      soilType: farm.soilType || "",
      preferredCrops: (farm.preferredCrops || []).join(", "),
      latitude: farm.latitude,
      longitude: farm.longitude,
      alertsEnabled: farm.alertsEnabled,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const removeFarm = (farm) => {
    if (!window.confirm(`Delete farm “${farm.name}”?`)) return;
    run("farm-delete", async () => {
      await deleteFarm(farm.id);
      await load();
    }, "Farm removed.");
  };

  const saveAddress = (e) => {
    e.preventDefault();
    run(
      "address",
      async () => {
        if (editingAddress) await updateAddress(editingAddress, addressForm);
        else await createAddress(addressForm);
        setAddressForm(BLANK_ADDRESS);
        setEditingAddress("");
        await load();
      },
      editingAddress ? "Address updated." : "Address added."
    );
  };

  const editAddress = (address) => {
    setEditingAddress(address.id);
    setAddressForm({
      label: address.label,
      recipientName: address.recipientName,
      phone: address.phone,
      line1: address.line1,
      line2: address.line2 || "",
      city: address.city,
      state: address.state,
      pincode: address.pincode,
      isDefault: address.isDefault,
    });
  };

  const removeAddress = (address) => {
    if (!window.confirm(`Delete the address “${address.label}”?`)) return;
    run("address-delete", async () => {
      await deleteAddress(address.id);
      await load();
    }, "Address removed.");
  };

  return (
    <div className="page">
      <h1>Profile</h1>
      <p className="subtitle">Account details, farm profiles and delivery addresses.</p>
      {error && <p className="error-text" role="alert">{error}</p>}

      <div className="split-layout">
        <section className="card">
          <h2>Account</h2>
          <form onSubmit={saveAccount}>
            <label htmlFor="profile-name">Full name</label>
            <input id="profile-name" required minLength={2} value={account.name} onChange={(e) => setAccount({ ...account, name: e.target.value })} />
            <label htmlFor="profile-email">Email</label>
            <input id="profile-email" value={user.email} disabled />
            <p className="field-hint">Email changes are not supported in this version.</p>
            <label htmlFor="profile-phone">Phone</label>
            <input id="profile-phone" value={account.phone} onChange={(e) => setAccount({ ...account, phone: e.target.value })} placeholder="+91 90000 00000" />
            <button type="submit" disabled={busy === "account"}>{busy === "account" ? "Saving…" : "Save account"}</button>
          </form>

          <h2 className="section-gap">Change password</h2>
          <form onSubmit={savePassword}>
            <label htmlFor="current-password">Current password</label>
            <input id="current-password" type="password" autoComplete="current-password" required value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} />
            <label htmlFor="new-password">New password</label>
            <input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} />
            <button type="submit" disabled={busy === "password"}>{busy === "password" ? "Updating…" : "Update password"}</button>
          </form>
        </section>

        <section className="card">
          <h2>Farm profiles</h2>
          {farms.length === 0 && <p className="empty-state">No farms saved yet.</p>}
          <ul className="entity-list">
            {farms.map((farm) => (
              <li key={farm.id}>
                <div>
                  <strong>{farm.name}</strong>
                  <div className="muted small">
                    {[farm.village, farm.district, farm.state].filter(Boolean).join(", ") || "Location not set"}
                    {farm.areaAcres ? ` · ${farm.areaAcres} acres` : ""}
                    {farm.latitude !== null ? " · GPS saved" : ""}
                  </div>
                  <div className="muted small">
                    {farm.alertsEnabled ? "Weather alerts on" : "Weather alerts off"}
                    {farm.preferredCrops.length ? ` · ${farm.preferredCrops.join(", ")}` : ""}
                  </div>
                </div>
                <div className="entity-actions">
                  <button type="button" className="secondary-btn small-btn" onClick={() => editFarm(farm)}>Edit</button>
                  <button type="button" className="delete-btn" onClick={() => removeFarm(farm)} aria-label={`Delete ${farm.name}`}>Delete</button>
                </div>
              </li>
            ))}
          </ul>

          <h3 className="section-gap">{editingFarm ? "Edit farm" : "Add a farm"}</h3>
          <form onSubmit={saveFarm}>
            <label htmlFor="farm-name">Farm name</label>
            <input id="farm-name" required minLength={2} value={farmForm.name} onChange={(e) => setFarmForm({ ...farmForm, name: e.target.value })} placeholder="e.g. North field" />
            <div className="form-grid">
              <div>
                <label htmlFor="farm-village">Village</label>
                <input id="farm-village" value={farmForm.village} onChange={(e) => setFarmForm({ ...farmForm, village: e.target.value })} />
              </div>
              <div>
                <label htmlFor="farm-district">District</label>
                <input id="farm-district" value={farmForm.district} onChange={(e) => setFarmForm({ ...farmForm, district: e.target.value })} />
              </div>
              <div>
                <label htmlFor="farm-state">State</label>
                <StateSelect
                  id="farm-state"
                  label="State"
                  value={farmForm.state}
                  onChange={(value) => setFarmForm({ ...farmForm, state: value })}
                />
              </div>
              <div>
                <label htmlFor="farm-area">Area (acres)</label>
                <input id="farm-area" type="number" min={0} step="0.1" value={farmForm.areaAcres} onChange={(e) => setFarmForm({ ...farmForm, areaAcres: e.target.value })} />
              </div>
              <div>
                <label htmlFor="farm-soil">Soil type</label>
                <input id="farm-soil" value={farmForm.soilType} onChange={(e) => setFarmForm({ ...farmForm, soilType: e.target.value })} placeholder="e.g. black cotton" />
              </div>
              <div>
                <label htmlFor="farm-crops">Preferred crops</label>
                <input id="farm-crops" value={farmForm.preferredCrops} onChange={(e) => setFarmForm({ ...farmForm, preferredCrops: e.target.value })} placeholder="rice, cotton" />
              </div>
            </div>

            <label className="checkbox-row">
              <input type="checkbox" checked={farmForm.alertsEnabled} onChange={(e) => setFarmForm({ ...farmForm, alertsEnabled: e.target.checked })} />
              Enable severe-weather alerts for this farm
            </label>

            <button type="button" className="secondary-btn" onClick={() => captureLocation()} disabled={locating}>
              {locating ? "Detecting location…" : "Detect my location automatically"}
            </button>
            <p className="field-hint">
              {farmForm.latitude !== null
                ? `Coordinates: ${farmForm.latitude.toFixed(4)}, ${farmForm.longitude.toFixed(4)}`
                : "Coordinates are optional. Stored only to fetch weather and send alerts for this farm."}
            </p>
            {geoNote && <p className="field-hint">{geoNote}</p>}

            <button type="submit" disabled={busy === "farm"}>{editingFarm ? "Update farm" : "Add farm"}</button>
            {editingFarm && (
              <button type="button" className="link-btn" onClick={() => { setEditingFarm(""); setFarmForm(BLANK_FARM); }}>
                Cancel edit
              </button>
            )}
          </form>
        </section>
      </div>

      <section className="card">
        <h2>Delivery addresses</h2>
        {addresses.length === 0 && <p className="empty-state">No addresses saved yet.</p>}
        <ul className="entity-list">
          {addresses.map((address) => (
            <li key={address.id}>
              <div>
                <strong>{address.recipientName}</strong> <span className="badge badge-neutral">{address.label}</span>
                {address.isDefault && <span className="badge badge-info">Default</span>}
                <div className="muted small">
                  {[address.line1, address.line2, address.city, address.state, address.pincode].filter(Boolean).join(", ")}
                </div>
                <div className="muted small">{address.phone}</div>
              </div>
              <div className="entity-actions">
                <button type="button" className="secondary-btn small-btn" onClick={() => editAddress(address)}>Edit</button>
                <button type="button" className="delete-btn" onClick={() => removeAddress(address)} aria-label="Delete address">Delete</button>
              </div>
            </li>
          ))}
        </ul>

        <h3 className="section-gap">{editingAddress ? "Edit address" : "Add an address"}</h3>
        <form onSubmit={saveAddress}>
          <div className="form-grid">
            <div>
              <label htmlFor="addr-name">Recipient</label>
              <input id="addr-name" required value={addressForm.recipientName} onChange={(e) => setAddressForm({ ...addressForm, recipientName: e.target.value })} />
            </div>
            <div>
              <label htmlFor="addr-phone">Phone</label>
              <input id="addr-phone" required value={addressForm.phone} onChange={(e) => setAddressForm({ ...addressForm, phone: e.target.value })} />
            </div>
            <div>
              <label htmlFor="addr-line1">Line 1</label>
              <input id="addr-line1" required minLength={5} value={addressForm.line1} onChange={(e) => setAddressForm({ ...addressForm, line1: e.target.value })} />
            </div>
            <div>
              <label htmlFor="addr-line2">Line 2</label>
              <input id="addr-line2" value={addressForm.line2} onChange={(e) => setAddressForm({ ...addressForm, line2: e.target.value })} />
            </div>
            <div>
              <label htmlFor="addr-city">City / village</label>
              <input id="addr-city" required value={addressForm.city} onChange={(e) => setAddressForm({ ...addressForm, city: e.target.value })} />
            </div>
            <div>
              <label htmlFor="addr-state">State</label>
              <StateSelect
                id="addr-state"
                label="State"
                required
                value={addressForm.state}
                onChange={(value) => setAddressForm({ ...addressForm, state: value })}
              />
            </div>
            <div>
              <label htmlFor="addr-pincode">Pincode</label>
              <input id="addr-pincode" required maxLength={6} value={addressForm.pincode} onChange={(e) => setAddressForm({ ...addressForm, pincode: e.target.value })} />
            </div>
            <div>
              <label htmlFor="addr-label">Label</label>
              <input id="addr-label" value={addressForm.label} onChange={(e) => setAddressForm({ ...addressForm, label: e.target.value })} />
            </div>
          </div>
          <label className="checkbox-row">
            <input type="checkbox" checked={addressForm.isDefault} onChange={(e) => setAddressForm({ ...addressForm, isDefault: e.target.checked })} />
            Use as default address
          </label>
          <button type="submit" disabled={busy === "address"}>{editingAddress ? "Update address" : "Add address"}</button>
          {editingAddress && (
            <button type="button" className="link-btn" onClick={() => { setEditingAddress(""); setAddressForm(BLANK_ADDRESS); }}>
              Cancel edit
            </button>
          )}
        </form>
      </section>
    </div>
  );
}
