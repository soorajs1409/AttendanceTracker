const React = require('react');
const { useState, useEffect } = React;
const {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
} = require('react-native');
const Location = require('expo-location');
const MobileMapPicker = require('../components/MobileMapPicker');
const {
  getConnectionConfig,
  saveConnectionConfig,
  saveSettings,
  fetchStatus,
  setOnboardingCompleted,
} = require('../api');
const { syncGeofenceRegistration } = require('../geofence');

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

function OnboardingScreen({
  theme = 'light',
  onToggleTheme,
  initialSettings,
  onComplete,
}) {
  const isDark = theme === 'dark';

  // 1. Server connection
  const [serverUrl, setServerUrl] = useState('');
  const [apiKey, setApiKey] = useState('my_super_secret_key_123');
  const [showKey, setShowKey] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState(null);

  // 2. Workplace coordinates & geofence
  const [workName, setWorkName] = useState(
    initialSettings?.work_name || 'Office'
  );
  const [latitude, setLatitude] = useState(
    initialSettings?.work_latitude &&
      Number(initialSettings.work_latitude) !== 0
      ? String(initialSettings.work_latitude)
      : '12.900752'
  );
  const [longitude, setLongitude] = useState(
    initialSettings?.work_longitude &&
      Number(initialSettings.work_longitude) !== 0
      ? String(initialSettings.work_longitude)
      : '77.694440'
  );
  const [radiusMeters, setRadiusMeters] = useState(
    initialSettings?.radius_meters || 100
  );

  // 3. Arrival window & workdays
  const [windowStart, setWindowStart] = useState(
    initialSettings?.window_start || '09:00'
  );
  const [windowEnd, setWindowEnd] = useState(
    initialSettings?.window_end || '10:00'
  );
  const [workDays, setWorkDays] = useState(
    initialSettings?.work_days || [1, 2, 3, 4, 5]
  );

  // Search & GPS helpers
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);

  // Submission state
  const [finishing, setFinishing] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  function applyServerSettings(s) {
    if (!s) return;
    if (s.work_name) setWorkName(s.work_name);
    if (Number(s.work_latitude) !== 0) setLatitude(String(s.work_latitude));
    if (Number(s.work_longitude) !== 0) setLongitude(String(s.work_longitude));
    if (s.radius_meters) setRadiusMeters(Number(s.radius_meters));
    if (s.window_start) setWindowStart(s.window_start);
    if (s.window_end) setWindowEnd(s.window_end);
    if (Array.isArray(s.work_days) && s.work_days.length > 0) {
      setWorkDays(s.work_days);
    }
  }

  useEffect(() => {
    getConnectionConfig().then((cfg) => {
      if (cfg.serverUrl) setServerUrl(cfg.serverUrl);
      if (cfg.apiKey) setApiKey(cfg.apiKey);
      fetchStatus()
        .then((data) => applyServerSettings(data?.settings))
        .catch(() => {
          // Ignore if server URL is not yet reachable
        });
    });
  }, []);

  function toggleWorkDay(dayId) {
    setWorkDays((prev) =>
      prev.includes(dayId)
        ? prev.filter((d) => d !== dayId)
        : [...prev, dayId].sort((a, b) => a - b)
    );
  }

  async function handleTestConnection() {
    const trimmedUrl = serverUrl.trim();
    if (!trimmedUrl) {
      setConnResult({
        success: false,
        msg: 'Please enter a server URL first.',
      });
      return;
    }
    setTestingConn(true);
    setConnResult(null);
    try {
      const data = await fetchStatus({
        overrideServerUrl: trimmedUrl,
        overrideApiKey: apiKey.trim(),
      });
      setConnResult({
        success: true,
        msg: `Connected (${data?.settings?.work_name || 'Server Online'}).`,
      });
      applyServerSettings(data?.settings);
    } catch (err) {
      setConnResult({
        success: false,
        msg: `Connection failed: ${err.message || 'Unable to reach server'}.`,
      });
    } finally {
      setTestingConn(false);
    }
  }

  async function handleUseCurrentLocation() {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Location Permission Required',
          'Please allow location access to auto-fill your workplace coordinates.'
        );
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      setLatitude(String(lat));
      setLongitude(String(lng));
    } catch (err) {
      Alert.alert(
        'GPS Error',
        err.message || 'Unable to retrieve current location.'
      );
    } finally {
      setLocating(false);
    }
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
            'User-Agent': 'AttendanceTrackerMobileSetup/1.0',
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

  function handleSelectSearchResult(item) {
    const lat = Number(parseFloat(item.lat).toFixed(6));
    const lon = Number(parseFloat(item.lon).toFixed(6));
    setLatitude(String(lat));
    setLongitude(String(lon));
    const shortName = item.display_name.split(',')[0];
    if (shortName && workName === 'Office') {
      setWorkName(shortName);
    }
    setSearchResults([]);
    setSearchQuery('');
  }

  async function handleCompleteSetup() {
    setFinishing(true);
    setSubmitError(null);

    const trimmedUrl = serverUrl.trim().replace(/\/+$/, '');
    const trimmedKey = apiKey.trim();
    const latNum = Number(latitude);
    const lngNum = Number(longitude);

    if (!trimmedUrl) {
      setSubmitError('Server URL is required.');
      setFinishing(false);
      return;
    }

    if (
      Number.isNaN(latNum) ||
      Number.isNaN(lngNum) ||
      (latNum === 0 && lngNum === 0)
    ) {
      setSubmitError('Please set valid workplace map coordinates.');
      setFinishing(false);
      return;
    }

    try {
      await saveConnectionConfig({
        serverUrl: trimmedUrl,
        apiKey: trimmedKey,
      });

      const payload = {
        work_name: workName.trim() || 'Office',
        work_latitude: latNum,
        work_longitude: lngNum,
        radius_meters: radiusMeters,
        window_start: windowStart.trim() || '09:00',
        window_end: windowEnd.trim() || '10:00',
        work_days: workDays,
      };

      const settingsRes = await saveSettings(payload);

      try {
        await syncGeofenceRegistration(settingsRes.settings);
      } catch (geoErr) {
        console.warn('Geofence warning during setup:', geoErr);
      }

      await setOnboardingCompleted(true);

      if (onComplete) {
        onComplete();
      }
    } catch (err) {
      setSubmitError(
        `Setup failed: ${err.message || 'Could not connect to server'}. Please verify server URL & key.`
      );
    } finally {
      setFinishing(false);
    }
  }

  return (
    <ScrollView
      style={[styles.container, isDark && styles.containerDark]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* Top Welcome Banner */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <View style={styles.heroHeaderRow}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <View
              style={[styles.heroBadge, isDark && styles.heroBadgeDark]}
            >
              <Text
                style={[
                  styles.heroBadgeText,
                  isDark && styles.textSecondaryDark,
                ]}
              >
                INITIAL SETUP
              </Text>
            </View>
            <Text style={[styles.heroTitle, isDark && styles.textPrimaryDark]}>
              Configure Server & Workplace
            </Text>
            <Text style={[styles.heroSub, isDark && styles.textSecondaryDark]}>
              Configure your server connection and office coordinates to begin
              tracking attendance.
            </Text>
          </View>

          {onToggleTheme && (
            <TouchableOpacity
              style={[styles.themeBtn, isDark && styles.outlineBtnDark]}
              onPress={onToggleTheme}
            >
              <Text
                style={[
                  styles.themeBtnText,
                  isDark && styles.textPrimaryDark,
                ]}
              >
                {isDark ? 'Light' : 'Dark'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Step 1: Server Connection */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <View style={[styles.stepHeader, isDark && styles.borderBottomDark]}>
          <View style={[styles.stepCircle, isDark && styles.primaryBtnDark]}>
            <Text
              style={[styles.stepNumber, isDark && styles.primaryBtnTextDark]}
            >
              1
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
              Server Connection
            </Text>
            <Text style={[styles.cardSub, isDark && styles.textSecondaryDark]}>
              Point to your local LAN IP or public server URL
            </Text>
          </View>
        </View>

        <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
          Server URL
        </Text>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          value={serverUrl}
          onChangeText={setServerUrl}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="http://192.168.1.50:3000 or https://..."
          placeholderTextColor="#71717a"
        />

        <View style={styles.rowBetween}>
          <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
            API Key
          </Text>
          <TouchableOpacity onPress={() => setShowKey((v) => !v)}>
            <Text style={[styles.linkText, isDark && styles.textSecondaryDark]}>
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
          style={[
            styles.outlineBtn,
            isDark && styles.outlineBtnDark,
            testingConn && styles.disabledBtn,
          ]}
          onPress={handleTestConnection}
          disabled={testingConn}
        >
          {testingConn ? (
            <ActivityIndicator
              color={isDark ? '#f4f4f5' : '#18181b'}
              size="small"
            />
          ) : (
            <Text
              style={[styles.outlineBtnText, isDark && styles.textPrimaryDark]}
            >
              Test Connection
            </Text>
          )}
        </TouchableOpacity>

        {connResult && (
          <View
            style={[
              styles.feedbackBox,
              connResult.success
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
                connResult.success
                  ? { color: isDark ? '#6ee7b7' : '#065f46' }
                  : { color: isDark ? '#fda4af' : '#9f1239' },
              ]}
            >
              {connResult.msg}
            </Text>
          </View>
        )}
      </View>

      {/* Step 2: Workplace Coordinates & Map */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <View style={[styles.stepHeader, isDark && styles.borderBottomDark]}>
          <View style={[styles.stepCircle, isDark && styles.primaryBtnDark]}>
            <Text
              style={[styles.stepNumber, isDark && styles.primaryBtnTextDark]}
            >
              2
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
              Workplace Coordinates (Lat & Long)
            </Text>
            <Text style={[styles.cardSub, isDark && styles.textSecondaryDark]}>
              Set the office pin and arrival boundary
            </Text>
          </View>
        </View>

        <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
          Workplace Name
        </Text>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          value={workName}
          onChangeText={setWorkName}
          placeholder="Office"
          placeholderTextColor="#71717a"
        />

        <View style={styles.coordRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
              Latitude
            </Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={latitude}
              onChangeText={setLatitude}
              keyboardType="numbers-and-punctuation"
              placeholder="12.9716"
              placeholderTextColor="#71717a"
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
              placeholder="77.5946"
              placeholderTextColor="#71717a"
            />
          </View>
        </View>

        <TouchableOpacity
          style={[styles.outlineBtn, isDark && styles.outlineBtnDark]}
          onPress={handleUseCurrentLocation}
          disabled={locating}
        >
          {locating ? (
            <ActivityIndicator
              color={isDark ? '#f4f4f5' : '#18181b'}
              size="small"
            />
          ) : (
            <Text
              style={[styles.outlineBtnText, isDark && styles.textPrimaryDark]}
            >
              Use My Location
            </Text>
          )}
        </TouchableOpacity>

        {/* Address Search */}
        <Text
          style={[
            styles.label,
            isDark && styles.textSecondaryDark,
            { marginTop: 10 },
          ]}
        >
          Search Office Address
        </Text>
        <View style={styles.searchRow}>
          <TextInput
            style={[
              styles.input,
              isDark && styles.inputDark,
              { flex: 1, marginBottom: 0 },
            ]}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search building, street, or landmark..."
            placeholderTextColor="#71717a"
            onSubmitEditing={handleSearchPlace}
          />
          <TouchableOpacity
            style={[styles.searchBtn, isDark && styles.primaryBtnDark]}
            onPress={handleSearchPlace}
            disabled={searching}
          >
            <Text
              style={[
                styles.searchBtnText,
                isDark && styles.primaryBtnTextDark,
              ]}
            >
              {searching ? '...' : 'Search'}
            </Text>
          </TouchableOpacity>
        </View>

        {searchResults.length > 0 && (
          <View style={[styles.resultsBox, isDark && styles.resultsBoxDark]}>
            {searchResults.map((item, idx) => (
              <TouchableOpacity
                key={String(item.place_id || idx)}
                style={[styles.resultItem, isDark && styles.borderBottomDark]}
                onPress={() => handleSelectSearchResult(item)}
              >
                <Text
                  style={[styles.resultText, isDark && styles.textPrimaryDark]}
                  numberOfLines={2}
                >
                  {item.display_name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <Text
          style={[
            styles.label,
            isDark && styles.textSecondaryDark,
            { marginTop: 12 },
          ]}
        >
          Interactive Map (Tap or drag pin to adjust)
        </Text>
        <View style={styles.mapContainer}>
          <MobileMapPicker
            latitude={Number(latitude) || 12.9716}
            longitude={Number(longitude) || 77.5946}
            radiusMeters={radiusMeters}
            onChangeCoords={(lat, lng) => {
              setLatitude(String(lat));
              setLongitude(String(lng));
            }}
          />
        </View>

        <Text
          style={[
            styles.label,
            isDark && styles.textSecondaryDark,
            { marginTop: 12 },
          ]}
        >
          Geofence Radius: {radiusMeters}m
        </Text>
        <View style={styles.chipRow}>
          {RADIUS_PRESETS.map((r) => {
            const active = radiusMeters === r;
            return (
              <TouchableOpacity
                key={r}
                style={[
                  styles.chip,
                  isDark && styles.chipDark,
                  active &&
                    (isDark ? styles.chipActiveDark : styles.chipActive),
                ]}
                onPress={() => setRadiusMeters(r)}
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
                  {r}m
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Step 3: Arrival Window & Workdays */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <View style={[styles.stepHeader, isDark && styles.borderBottomDark]}>
          <View style={[styles.stepCircle, isDark && styles.primaryBtnDark]}>
            <Text
              style={[styles.stepNumber, isDark && styles.primaryBtnTextDark]}
            >
              3
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
              Arrival Window & Workdays
            </Text>
            <Text style={[styles.cardSub, isDark && styles.textSecondaryDark]}>
              Arrivals by window end qualify as WFO
            </Text>
          </View>
        </View>

        <View style={styles.coordRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
              Window Start (24h)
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
              Window End (Cutoff)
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

        <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
          Working Days
        </Text>
        <View style={styles.chipRow}>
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
      </View>

      {submitError && (
        <View
          style={[
            styles.feedbackBox,
            isDark ? styles.feedbackErrorDark : styles.feedbackError,
          ]}
        >
          <Text
            style={[
              styles.feedbackText,
              { color: isDark ? '#fda4af' : '#9f1239' },
            ]}
          >
            {submitError}
          </Text>
        </View>
      )}

      <TouchableOpacity
        style={[
          styles.finishBtn,
          isDark && styles.primaryBtnDark,
          finishing && styles.disabledBtn,
        ]}
        onPress={handleCompleteSetup}
        disabled={finishing}
      >
        {finishing ? (
          <ActivityIndicator
            color={isDark ? '#09090b' : '#ffffff'}
            size="small"
          />
        ) : (
          <Text
            style={[
              styles.finishBtnText,
              isDark && styles.primaryBtnTextDark,
            ]}
          >
            Complete Setup & Continue
          </Text>
        )}
      </TouchableOpacity>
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
    paddingBottom: 40,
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
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  heroBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#f4f4f5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    marginBottom: 8,
  },
  heroBadgeDark: {
    backgroundColor: '#27272a',
  },
  heroBadgeText: {
    color: '#52525b',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  heroTitle: {
    color: '#18181b',
    fontSize: 17,
    fontWeight: '600',
  },
  heroSub: {
    color: '#71717a',
    fontSize: 12,
    marginTop: 4,
    lineHeight: 17,
  },
  themeBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#e4e4e7',
    backgroundColor: '#fafafa',
  },
  themeBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#3f3f46',
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f4f4f5',
  },
  borderBottomDark: {
    borderBottomColor: '#27272a',
  },
  stepCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#18181b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumber: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#18181b',
  },
  cardSub: {
    fontSize: 11,
    color: '#71717a',
    marginTop: 1,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: '#52525b',
    marginBottom: 4,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  linkText: {
    fontSize: 11,
    color: '#52525b',
    fontWeight: '600',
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
  coordRow: {
    flexDirection: 'row',
    gap: 8,
  },
  outlineBtn: {
    borderWidth: 1,
    borderColor: '#d4d4d8',
    borderRadius: 6,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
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
  searchRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  searchBtn: {
    backgroundColor: '#18181b',
    borderRadius: 6,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  searchBtnText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '600',
  },
  resultsBox: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    overflow: 'hidden',
    marginBottom: 10,
  },
  resultsBoxDark: {
    backgroundColor: '#09090b',
    borderColor: '#27272a',
  },
  resultItem: {
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f4f4f5',
  },
  resultText: {
    fontSize: 11,
    color: '#27272a',
  },
  mapContainer: {
    height: 220,
    borderRadius: 8,
    overflow: 'hidden',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#e4e4e7',
    backgroundColor: '#fafafa',
  },
  chipDark: {
    borderColor: '#3f3f46',
    backgroundColor: '#09090b',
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
  primaryBtnDark: {
    backgroundColor: '#f4f4f5',
  },
  primaryBtnTextDark: {
    color: '#09090b',
  },
  finishBtn: {
    backgroundColor: '#18181b',
    borderRadius: 6,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  feedbackBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 6,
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

module.exports = OnboardingScreen;
