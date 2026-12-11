const React = require('react');
const { useState, useEffect } = React;
const {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} = require('react-native');
const Location = require('expo-location');
const MobileMapPicker = require('../components/MobileMapPicker');
const {
  getConnectionConfig,
  saveConnectionConfig,
  saveSettings,
  fetchStatus,
} = require('../api');
const {
  syncGeofenceRegistration,
  stopGeofenceRegistration,
  processGeofenceEnterEvent,
} = require('../geofence');

const DAYS_OF_WEEK = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 0, label: 'Sun' },
];

const RADIUS_PRESETS = [50, 100, 150, 250, 500];

function SettingsScreen({
  statusData,
  geofenceState,
  onRefreshStatus,
  onRefreshGeofence,
  theme = 'light',
}) {
  const isDark = theme === 'dark';
  const s = statusData?.settings || {};

  const [workName, setWorkName] = useState(s.work_name || 'Office');
  const [latitude, setLatitude] = useState(String(s.work_latitude ?? 0));
  const [longitude, setLongitude] = useState(String(s.work_longitude ?? 0));
  const [radiusMeters, setRadiusMeters] = useState(
    Number(s.radius_meters ?? 100)
  );
  const [windowStart, setWindowStart] = useState(s.window_start || '09:00');
  const [windowEnd, setWindowEnd] = useState(s.window_end || '10:00');
  const [workDays, setWorkDays] = useState(s.work_days || [1, 2, 3, 4, 5]);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);

  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState(null);

  const [geoMsg, setGeoMsg] = useState(null);
  const [simulating, setSimulating] = useState(false);

  const [serverUrl, setServerUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connMsg, setConnMsg] = useState(null);

  useEffect(() => {
    getConnectionConfig().then((cfg) => {
      setServerUrl(cfg.serverUrl);
      setApiKey(cfg.apiKey);
    });
  }, []);

  useEffect(() => {
    if (!statusData?.settings) return;
    const next = statusData.settings;
    setWorkName(next.work_name || 'Office');
    setLatitude(String(next.work_latitude ?? 0));
    setLongitude(String(next.work_longitude ?? 0));
    setRadiusMeters(Number(next.radius_meters ?? 100));
    setWindowStart(next.window_start || '09:00');
    setWindowEnd(next.window_end || '10:00');
    setWorkDays(next.work_days || [1, 2, 3, 4, 5]);
  }, [statusData]);

  function toggleWorkDay(dayId) {
    setWorkDays((prev) =>
      prev.includes(dayId)
        ? prev.filter((d) => d !== dayId)
        : [...prev, dayId].sort((a, b) => a - b)
    );
  }

  function stepRadius(delta) {
    setRadiusMeters((prev) =>
      Math.min(500, Math.max(50, Number(prev || 100) + delta))
    );
  }

  async function handleSearchPlace() {
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setSearchResults([]);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=4&q=${encodeURIComponent(
          q
        )}`,
        {
          headers: {
            'User-Agent': 'AttendanceTrackerMobile/1.0',
          },
        }
      );
      if (res.ok) {
        const list = await res.json();
        setSearchResults(list || []);
      }
    } catch {
      // Ignore offline search errors
    } finally {
      setSearching(false);
    }
  }

  async function handleUseCurrentGps() {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status === 'granted') {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
      } else {
        setSettingsMsg({
          type: 'error',
          text: 'Location permission denied on device.',
        });
      }
    } catch (err) {
      setSettingsMsg({
        type: 'error',
        text: err.message || 'Could not obtain current GPS position.',
      });
    } finally {
      setLocating(false);
    }
  }

  async function handleSaveSettings() {
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      const payload = {
        work_name: workName.trim() || 'Office',
        work_latitude: Number(latitude),
        work_longitude: Number(longitude),
        radius_meters: Number(radiusMeters),
        window_start: windowStart.trim(),
        window_end: windowEnd.trim(),
        work_days: workDays,
      };
      const res = await saveSettings(payload);
      const geoRes = await syncGeofenceRegistration(res.settings);
      if (onRefreshGeofence) await onRefreshGeofence();
      if (onRefreshStatus) await onRefreshStatus();

      setSettingsMsg({
        type: 'success',
        text: geoRes.active
          ? geoRes.mode === 'expo_go_live'
            ? `Saved & armed Live GPS Geofence (${geoRes.radius}m).`
            : `Saved & armed OS geofence (${geoRes.radius}m radius).`
          : `Saved to server. (${geoRes.reason || 'Grant location permission to arm geofence'})`,
      });
    } catch (err) {
      setSettingsMsg({
        type: 'error',
        text: err.message || 'Failed to save settings.',
      });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleArmGeofence() {
    setGeoMsg(null);
    try {
      const res = await syncGeofenceRegistration({
        work_latitude: Number(latitude),
        work_longitude: Number(longitude),
        radius_meters: Number(radiusMeters),
      });
      if (onRefreshGeofence) await onRefreshGeofence();
      setGeoMsg({
        type: res.active ? 'success' : 'error',
        text: res.active
          ? res.mode === 'expo_go_live'
            ? `Armed in Expo Go Live GPS mode (${res.radius}m radius).`
            : `OS circular geofence armed (${res.radius}m).`
          : res.reason || 'Could not arm geofence.',
      });
    } catch (err) {
      setGeoMsg({
        type: 'error',
        text: err?.message || 'Failed to arm geofence.',
      });
    }
  }

  async function handlePauseGeofence() {
    try {
      await stopGeofenceRegistration();
      if (onRefreshGeofence) await onRefreshGeofence();
      setGeoMsg({
        type: 'success',
        text: 'Geofencing paused on this device.',
      });
    } catch (err) {
      setGeoMsg({
        type: 'error',
        text: err?.message || 'Failed to pause geofence.',
      });
    }
  }

  async function handleSimulateEnter() {
    setSimulating(true);
    setGeoMsg(null);
    try {
      const out = await processGeofenceEnterEvent({
        latitude: Number(latitude) || null,
        longitude: Number(longitude) || null,
        now: new Date(),
        bypassScheduleGuard: true,
      });
      if (onRefreshStatus) await onRefreshStatus();
      if (out.queuedOffline) {
        setGeoMsg({
          type: 'error',
          text: 'Server unreachable — check-in queued offline for retry.',
        });
      } else if (out.result) {
        setGeoMsg({
          type: 'success',
          text: out.result.already_existed
            ? `Simulated entry: already checked in today (${out.result.status} at ${out.result.time}).`
            : `Simulated entry: marked ${out.result.status} at ${out.result.time}.`,
        });
      }
    } finally {
      setSimulating(false);
    }
  }

  async function handleSaveConnection() {
    setTestingConn(true);
    setConnMsg(null);
    try {
      await fetchStatus({
        overrideServerUrl: serverUrl,
        overrideApiKey: apiKey,
      });
      await saveConnectionConfig({ serverUrl, apiKey });
      setConnMsg({
        type: 'success',
        text: 'Connected to Attendance Server and saved credentials.',
      });
      if (onRefreshStatus) await onRefreshStatus();
    } catch (err) {
      await saveConnectionConfig({ serverUrl, apiKey });
      setConnMsg({
        type: 'error',
        text: `Saved locally, but connection check failed: ${err.message}`,
      });
    } finally {
      setTestingConn(false);
    }
  }

  return (
    <ScrollView
      style={[styles.container, isDark && styles.containerDark]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* 1. Geofencing Engine Card */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
          Geofencing Engine
        </Text>
        <Text style={[styles.cardSub, isDark && styles.textSecondaryDark]}>
          Monitors OS background regions (with Live GPS fallback) or simulates a
          geofence check-in
        </Text>

        <View
          style={[styles.permStatusBox, isDark && styles.permStatusBoxDark]}
        >
          <View style={styles.permRow}>
            <Text style={[styles.permKey, isDark && styles.textSecondaryDark]}>
              Status
            </Text>
            <Text
              style={{
                fontSize: 12,
                fontWeight: '600',
                color: geofenceState?.active
                  ? isDark
                    ? '#34d399'
                    : '#059669'
                  : isDark
                    ? '#fbbf24'
                    : '#d97706',
              }}
            >
              {geofenceState?.active
                ? geofenceState?.mode === 'expo_go_live'
                  ? 'ARMED (Expo Go Live GPS)'
                  : 'ARMED (OS Background)'
                : 'INACTIVE'}
            </Text>
          </View>
          <View style={styles.permRow}>
            <Text style={[styles.permKey, isDark && styles.textSecondaryDark]}>
              Location Permission
            </Text>
            <Text
              style={{
                fontSize: 12,
                fontWeight: '600',
                color:
                  geofenceState?.backgroundGranted ||
                  geofenceState?.foregroundGranted
                    ? isDark
                      ? '#34d399'
                      : '#059669'
                    : isDark
                      ? '#fbbf24'
                      : '#d97706',
              }}
            >
              {geofenceState?.backgroundGranted
                ? 'Always Allowed'
                : geofenceState?.foregroundGranted
                  ? 'While Using App'
                  : 'Not Granted'}
            </Text>
          </View>
        </View>

        <View style={styles.btnRow}>
          <TouchableOpacity
            style={[
              styles.primaryBtn,
              isDark && styles.primaryBtnDark,
              { flex: 1 },
            ]}
            onPress={handleArmGeofence}
          >
            <Text
              style={[
                styles.primaryBtnText,
                isDark && styles.primaryBtnTextDark,
              ]}
            >
              Arm Geofence
            </Text>
          </TouchableOpacity>

          {geofenceState?.active ? (
            <TouchableOpacity
              style={[
                styles.outlineBtn,
                isDark && styles.outlineBtnDark,
                { flex: 1 },
              ]}
              onPress={handlePauseGeofence}
            >
              <Text
                style={[
                  styles.outlineBtnText,
                  isDark && styles.textPrimaryDark,
                ]}
              >
                Pause
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          style={[styles.outlineBtn, isDark && styles.outlineBtnDark]}
          onPress={handleSimulateEnter}
          disabled={simulating}
        >
          <Text
            style={[styles.outlineBtnText, isDark && styles.textPrimaryDark]}
          >
            {simulating
              ? 'Triggering Check-In...'
              : 'Simulate Geofence Entry (Test)'}
          </Text>
        </TouchableOpacity>

        {geoMsg && (
          <View
            style={[
              styles.feedbackBox,
              geoMsg.type === 'success'
                ? isDark
                  ? styles.feedbackSuccessDark
                  : styles.feedbackSuccess
                : isDark
                  ? styles.feedbackErrorDark
                  : styles.feedbackError,
            ]}
          >
            <Text
              style={[
                styles.feedbackText,
                geoMsg.type === 'success'
                  ? { color: isDark ? '#6ee7b7' : '#065f46' }
                  : { color: isDark ? '#fda4af' : '#9f1239' },
              ]}
            >
              {geoMsg.text}
            </Text>
          </View>
        )}
      </View>

      {/* 2. Work Destination & Geofence Card */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
          Work Destination & Geofence
        </Text>
        <Text style={[styles.cardSub, isDark && styles.textSecondaryDark]}>
          Drop a pin at your workplace and configure arrival radius
        </Text>

        {/* Search & GPS Row */}
        <View style={styles.searchRow}>
          <TextInput
            style={[
              styles.input,
              isDark && styles.inputDark,
              { flex: 1, marginBottom: 0 },
            ]}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search workplace address..."
            placeholderTextColor="#71717a"
            onSubmitEditing={handleSearchPlace}
          />
          <TouchableOpacity
            style={[styles.smallActionBtn, isDark && styles.outlineBtnDark]}
            onPress={handleSearchPlace}
            disabled={searching}
          >
            <Text
              style={[
                styles.smallActionBtnText,
                isDark && styles.textPrimaryDark,
              ]}
            >
              {searching ? '...' : 'Search'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.smallActionBtn, isDark && styles.outlineBtnDark]}
            onPress={handleUseCurrentGps}
            disabled={locating}
          >
            <Text
              style={[
                styles.smallActionBtnText,
                isDark && styles.textPrimaryDark,
              ]}
            >
              {locating ? '...' : 'GPS'}
            </Text>
          </TouchableOpacity>
        </View>

        {searchResults.length > 0 && (
          <View
            style={[
              styles.searchResultsBox,
              isDark && styles.permStatusBoxDark,
            ]}
          >
            {searchResults.map((place) => (
              <TouchableOpacity
                key={String(place.place_id)}
                style={[
                  styles.searchResultItem,
                  isDark && styles.borderBottomDark,
                ]}
                onPress={() => {
                  setLatitude(Number(place.lat).toFixed(6));
                  setLongitude(Number(place.lon).toFixed(6));
                  setSearchResults([]);
                }}
              >
                <Text
                  style={[
                    styles.searchResultText,
                    isDark && styles.textPrimaryDark,
                  ]}
                  numberOfLines={2}
                >
                  {place.display_name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <MobileMapPicker
          latitude={Number(latitude) || 0}
          longitude={Number(longitude) || 0}
          radiusMeters={Number(radiusMeters) || 100}
          onChangeCoords={(lat, lng) => {
            setLatitude(String(lat));
            setLongitude(String(lng));
          }}
        />

        <Text
          style={[
            styles.label,
            isDark && styles.textSecondaryDark,
            { marginTop: 12 },
          ]}
        >
          Workplace Label
        </Text>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          value={workName}
          onChangeText={setWorkName}
          placeholder="Office HQ"
          placeholderTextColor="#71717a"
        />

        <View style={styles.twoCol}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
              Latitude
            </Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={latitude}
              onChangeText={setLatitude}
              keyboardType="numbers-and-punctuation"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
              Longitude
            </Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={longitude}
              onChangeText={setLongitude}
              keyboardType="numbers-and-punctuation"
            />
          </View>
        </View>

        {/* Geofence Radius Presets + Fine -10m/+10m */}
        <View
          style={[styles.radiusBox, isDark && styles.permStatusBoxDark]}
        >
          <View style={styles.radiusHeader}>
            <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
              Geofence Radius
            </Text>
            <View
              style={[
                styles.radiusBadgeWrap,
                isDark && styles.primaryBtnDark,
              ]}
            >
              <Text
                style={[
                  styles.radiusBadgeText,
                  isDark && styles.primaryBtnTextDark,
                ]}
              >
                {radiusMeters}m
              </Text>
            </View>
          </View>

          <View style={styles.presetRow}>
            {RADIUS_PRESETS.map((preset) => {
              const active = Number(radiusMeters) === preset;
              return (
                <TouchableOpacity
                  key={preset}
                  style={[
                    styles.chip,
                    isDark && styles.chipDark,
                    active &&
                      (isDark ? styles.chipActiveDark : styles.chipActive),
                  ]}
                  onPress={() => setRadiusMeters(preset)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      isDark && styles.textSecondaryDark,
                      active &&
                        (isDark
                          ? styles.chipTextActiveDark
                          : styles.chipTextActive),
                    ]}
                  >
                    {preset}m
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.btnRow, { marginTop: 8, marginBottom: 0 }]}>
            <TouchableOpacity
              style={[
                styles.outlineBtn,
                isDark && styles.outlineBtnDark,
                { flex: 1, paddingVertical: 6 },
              ]}
              onPress={() => stepRadius(-10)}
            >
              <Text
                style={[styles.outlineBtnText, isDark && styles.textPrimaryDark]}
              >
                -10m
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.outlineBtn,
                isDark && styles.outlineBtnDark,
                { flex: 1, paddingVertical: 6 },
              ]}
              onPress={() => stepRadius(10)}
            >
              <Text
                style={[styles.outlineBtnText, isDark && styles.textPrimaryDark]}
              >
                +10m
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Arrival Window */}
        <View style={[styles.twoCol, { marginTop: 12 }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
              Window Start (HH:MM)
            </Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={windowStart}
              onChangeText={setWindowStart}
              placeholder="09:00"
              placeholderTextColor="#71717a"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
              Window End (HH:MM)
            </Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={windowEnd}
              onChangeText={setWindowEnd}
              placeholder="10:00"
              placeholderTextColor="#71717a"
            />
          </View>
        </View>

        {/* Active Workdays */}
        <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
          Active Workdays
        </Text>
        <View style={styles.presetRow}>
          {DAYS_OF_WEEK.map((d) => {
            const active = workDays.includes(d.id);
            return (
              <TouchableOpacity
                key={d.id}
                style={[
                  styles.chip,
                  isDark && styles.chipDark,
                  active &&
                    (isDark ? styles.chipActiveDark : styles.chipActive),
                ]}
                onPress={() => toggleWorkDay(d.id)}
              >
                <Text
                  style={[
                    styles.chipText,
                    isDark && styles.textSecondaryDark,
                    active &&
                      (isDark
                        ? styles.chipTextActiveDark
                        : styles.chipTextActive),
                  ]}
                >
                  {d.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          style={[
            styles.primaryBtn,
            isDark && styles.primaryBtnDark,
            { marginTop: 14 },
          ]}
          onPress={handleSaveSettings}
          disabled={savingSettings}
        >
          <Text
            style={[
              styles.primaryBtnText,
              isDark && styles.primaryBtnTextDark,
            ]}
          >
            {savingSettings ? 'Saving...' : 'Save Location & Schedule'}
          </Text>
        </TouchableOpacity>

        {settingsMsg && (
          <View
            style={[
              styles.feedbackBox,
              settingsMsg.type === 'success'
                ? isDark
                  ? styles.feedbackSuccessDark
                  : styles.feedbackSuccess
                : isDark
                  ? styles.feedbackErrorDark
                  : styles.feedbackError,
            ]}
          >
            <Text
              style={[
                styles.feedbackText,
                settingsMsg.type === 'success'
                  ? { color: isDark ? '#6ee7b7' : '#065f46' }
                  : { color: isDark ? '#fda4af' : '#9f1239' },
              ]}
            >
              {settingsMsg.text}
            </Text>
          </View>
        )}
      </View>

      {/* 3. Centralized Server Connection Card */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
          Server Connection
        </Text>
        <Text style={[styles.cardSub, isDark && styles.textSecondaryDark]}>
          Configure your self-hosted server URL and X-API-Key
        </Text>

        <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
          Server Base URL
        </Text>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          value={serverUrl}
          onChangeText={setServerUrl}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="http://192.168.1.50:3000"
          placeholderTextColor="#71717a"
        />

        <View style={styles.radiusHeader}>
          <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
            Pre-Shared API Key (X-API-Key)
          </Text>
          <TouchableOpacity onPress={() => setShowKey((v) => !v)}>
            <Text
              style={{
                fontSize: 11,
                color: isDark ? '#d4d4d8' : '#3f3f46',
                fontWeight: '600',
              }}
            >
              {showKey ? 'Hide' : 'Show'}
            </Text>
          </TouchableOpacity>
        </View>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          value={apiKey}
          onChangeText={setApiKey}
          secureTextEntry={!showKey}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="my_super_secret_key_123"
          placeholderTextColor="#71717a"
        />

        <TouchableOpacity
          style={[styles.outlineBtn, isDark && styles.outlineBtnDark]}
          onPress={handleSaveConnection}
          disabled={testingConn}
        >
          <Text
            style={[styles.outlineBtnText, isDark && styles.textPrimaryDark]}
          >
            {testingConn ? 'Testing...' : 'Save & Test Connection'}
          </Text>
        </TouchableOpacity>

        {connMsg && (
          <View
            style={[
              styles.feedbackBox,
              connMsg.type === 'success'
                ? isDark
                  ? styles.feedbackSuccessDark
                  : styles.feedbackSuccess
                : isDark
                  ? styles.feedbackErrorDark
                  : styles.feedbackError,
            ]}
          >
            <Text
              style={[
                styles.feedbackText,
                connMsg.type === 'success'
                  ? { color: isDark ? '#6ee7b7' : '#065f46' }
                  : { color: isDark ? '#fda4af' : '#9f1239' },
              ]}
            >
              {connMsg.text}
            </Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fafafa',
  },
  containerDark: {
    backgroundColor: '#09090b',
  },
  content: {
    padding: 14,
    paddingBottom: 36,
    gap: 12,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    padding: 15,
    borderWidth: 1,
    borderColor: '#e4e4e7',
  },
  cardDark: {
    backgroundColor: '#18181b',
    borderColor: '#27272a',
  },
  textPrimaryDark: {
    color: '#f4f4f5',
  },
  textSecondaryDark: {
    color: '#a1a1aa',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#18181b',
  },
  cardSub: {
    fontSize: 11,
    color: '#71717a',
    marginTop: 2,
    marginBottom: 12,
  },
  permStatusBox: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    padding: 10,
    gap: 6,
    marginBottom: 10,
  },
  permStatusBoxDark: {
    backgroundColor: '#09090b',
    borderColor: '#27272a',
  },
  permRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  permKey: {
    fontSize: 12,
    color: '#71717a',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  smallActionBtn: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    paddingHorizontal: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smallActionBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#27272a',
  },
  searchResultsBox: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    marginBottom: 10,
    overflow: 'hidden',
  },
  searchResultItem: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#e4e4e7',
  },
  borderBottomDark: {
    borderBottomColor: '#27272a',
  },
  searchResultText: {
    fontSize: 11,
    color: '#27272a',
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: '#52525b',
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#18181b',
    marginBottom: 10,
  },
  inputDark: {
    backgroundColor: '#09090b',
    borderColor: '#3f3f46',
    color: '#f4f4f5',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 8,
  },
  radiusBox: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    padding: 10,
  },
  radiusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  radiusBadgeWrap: {
    backgroundColor: '#18181b',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  radiusBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '600',
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#e4e4e7',
    backgroundColor: '#ffffff',
  },
  chipDark: {
    borderColor: '#3f3f46',
    backgroundColor: '#18181b',
  },
  chipActive: {
    backgroundColor: '#18181b',
    borderColor: '#18181b',
  },
  chipActiveDark: {
    backgroundColor: '#f4f4f5',
    borderColor: '#f4f4f5',
  },
  chipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#52525b',
  },
  chipTextActive: {
    color: '#ffffff',
  },
  chipTextActiveDark: {
    color: '#09090b',
  },
  primaryBtn: {
    backgroundColor: '#18181b',
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnDark: {
    backgroundColor: '#f4f4f5',
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  primaryBtnTextDark: {
    color: '#09090b',
  },
  outlineBtn: {
    borderWidth: 1,
    borderColor: '#d4d4d8',
    backgroundColor: '#ffffff',
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnDark: {
    borderColor: '#3f3f46',
    backgroundColor: '#09090b',
  },
  outlineBtnText: {
    color: '#18181b',
    fontSize: 12,
    fontWeight: '600',
  },
  feedbackBox: {
    marginTop: 10,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
  },
  feedbackSuccess: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
  },
  feedbackSuccessDark: {
    backgroundColor: 'rgba(6,78,59,0.35)',
    borderColor: 'rgba(16,185,129,0.45)',
  },
  feedbackError: {
    backgroundColor: '#fff1f2',
    borderColor: '#fecdd3',
  },
  feedbackErrorDark: {
    backgroundColor: 'rgba(136,19,55,0.3)',
    borderColor: 'rgba(244,63,94,0.45)',
  },
  feedbackText: {
    fontSize: 11,
    fontWeight: '600',
  },
});

module.exports = SettingsScreen;
