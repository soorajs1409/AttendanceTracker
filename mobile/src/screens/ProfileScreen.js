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
  Linking,
  Alert,
} = require('react-native');
const {
  getAuthUser,
  updateProfile,
  getApkDownloadUrl,
} = require('../api');

function ProfileScreen({
  statusData,
  theme = 'light',
  onToggleTheme,
  onRefreshStatus,
  onReopenSetup,
  onLogout,
}) {
  const isDark = theme === 'dark';
  const [username, setUsername] = useState(
    statusData?.user?.username || 'sunil'
  );
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (statusData?.user?.username) {
      setUsername(statusData.user.username);
    } else {
      getAuthUser().then((u) => {
        if (u?.username) setUsername(u.username);
      });
    }
  }, [statusData]);

  async function handleSaveProfile() {
    setFeedback(null);
    if (!username.trim()) {
      setFeedback({ type: 'error', text: 'Username cannot be empty.' });
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        username: username.trim(),
        ...(password ? { password } : {}),
      });
      setPassword('');
      setFeedback({ type: 'success', text: 'User profile updated.' });
      if (onRefreshStatus) await onRefreshStatus();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Failed to update profile.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadApk() {
    try {
      const url = await getApkDownloadUrl();
      await Linking.openURL(url);
    } catch (err) {
      Alert.alert(
        'APK Download',
        err.message || 'Could not open APK download link.'
      );
    }
  }

  return (
    <ScrollView
      style={[styles.container, isDark && styles.containerDark]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* 1. User Credentials Card */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <View style={[styles.headerRow, isDark && styles.borderBottomDark]}>
          <View style={[styles.avatar, isDark && styles.avatarDark]}>
            <Text style={[styles.avatarText, isDark && styles.avatarTextDark]}>
              {(username || 'U').slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View>
            <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
              User Profile
            </Text>
            <Text style={[styles.cardSub, isDark && styles.textSecondaryDark]}>
              Update your login username and password
            </Text>
          </View>
        </View>

        <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
          Username
        </Text>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="sunil"
          placeholderTextColor="#71717a"
        />

        <View style={styles.rowBetween}>
          <Text style={[styles.label, isDark && styles.textSecondaryDark]}>
            New Password{' '}
            <Text style={styles.optionalHint}>(leave blank to keep current)</Text>
          </Text>
          <TouchableOpacity onPress={() => setShowPass((v) => !v)}>
            <Text style={[styles.linkText, isDark && styles.textSecondaryDark]}>
              {showPass ? 'Hide' : 'Show'}
            </Text>
          </TouchableOpacity>
        </View>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPass}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Enter new password"
          placeholderTextColor="#71717a"
        />

        {feedback && (
          <View
            style={[
              styles.feedbackBox,
              feedback.type === 'success'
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
                feedback.type === 'success'
                  ? { color: isDark ? '#6ee7b7' : '#065f46' }
                  : { color: isDark ? '#fda4af' : '#9f1239' },
              ]}
            >
              {feedback.text}
            </Text>
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.primaryBtn,
            isDark && styles.primaryBtnDark,
            saving && styles.disabledBtn,
          ]}
          onPress={handleSaveProfile}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator
              color={isDark ? '#09090b' : '#ffffff'}
              size="small"
            />
          ) : (
            <Text
              style={[
                styles.primaryBtnText,
                isDark && styles.primaryBtnTextDark,
              ]}
            >
              Save Changes
            </Text>
          )}
        </TouchableOpacity>
      </View>

      {/* 2. Appearance Switcher Card */}
      {onToggleTheme && (
        <View style={[styles.card, isDark && styles.cardDark, styles.splitRow]}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
              Appearance
            </Text>
            <Text style={[styles.cardSub, isDark && styles.textSecondaryDark]}>
              Currently using {isDark ? 'Dark Mode' : 'Light Mode'}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.outlineBtn, isDark && styles.outlineBtnDark]}
            onPress={onToggleTheme}
          >
            <Text
              style={[styles.outlineBtnText, isDark && styles.textPrimaryDark]}
            >
              {isDark ? 'Switch to Light' : 'Switch to Dark'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 3. Android Application Download Card */}
      <View style={[styles.card, isDark && styles.cardDark, styles.splitRow]}>
        <View style={{ flex: 1, paddingRight: 10 }}>
          <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
            Android Application
          </Text>
          <Text style={[styles.cardSub, isDark && styles.textSecondaryDark]}>
            Download the latest mobile APK for automatic workplace geofencing
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.smallPrimaryBtn, isDark && styles.primaryBtnDark]}
          onPress={handleDownloadApk}
        >
          <Text
            style={[
              styles.primaryBtnText,
              isDark && styles.primaryBtnTextDark,
            ]}
          >
            Download APK
          </Text>
        </TouchableOpacity>
      </View>

      {/* 4. Session & Setup Actions */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <Text style={[styles.sectionLabel, isDark && styles.textSecondaryDark]}>
          SESSION & SETUP
        </Text>

        <View style={styles.actionStack}>
          <TouchableOpacity
            style={[styles.secondaryBtn, isDark && styles.outlineBtnDark]}
            onPress={onReopenSetup}
          >
            <Text
              style={[
                styles.secondaryBtnText,
                isDark && styles.textPrimaryDark,
              ]}
            >
              Run Initial Setup
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.logoutBtn, isDark && styles.logoutBtnDark]}
            onPress={onLogout}
          >
            <Text
              style={[
                styles.logoutBtnText,
                isDark && { color: '#fda4af' },
              ]}
            >
              Log Out
            </Text>
          </TouchableOpacity>
        </View>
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
    gap: 12,
    paddingBottom: 32,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    padding: 16,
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 14,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f4f4f5',
  },
  borderBottomDark: {
    borderBottomColor: '#27272a',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#18181b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarDark: {
    backgroundColor: '#f4f4f5',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#ffffff',
  },
  avatarTextDark: {
    color: '#09090b',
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
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: '#3f3f46',
    marginBottom: 5,
  },
  optionalHint: {
    fontWeight: '400',
    color: '#a1a1aa',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  linkText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#52525b',
  },
  input: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13,
    color: '#18181b',
    marginBottom: 12,
  },
  inputDark: {
    backgroundColor: '#09090b',
    borderColor: '#3f3f46',
    color: '#f4f4f5',
  },
  primaryBtn: {
    backgroundColor: '#18181b',
    borderRadius: 6,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  smallPrimaryBtn: {
    backgroundColor: '#18181b',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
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
  disabledBtn: {
    opacity: 0.6,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  outlineBtn: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
  },
  outlineBtnDark: {
    backgroundColor: '#09090b',
    borderColor: '#3f3f46',
  },
  outlineBtnText: {
    color: '#27272a',
    fontSize: 12,
    fontWeight: '600',
  },
  feedbackBox: {
    padding: 10,
    borderRadius: 6,
    marginBottom: 10,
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
  sectionLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#a1a1aa',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  actionStack: {
    gap: 8,
  },
  secondaryBtn: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: '#3f3f46',
    fontSize: 12,
    fontWeight: '600',
  },
  logoutBtn: {
    backgroundColor: '#fff1f2',
    borderWidth: 1,
    borderColor: '#fecdd3',
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
  },
  logoutBtnDark: {
    backgroundColor: 'rgba(136,19,55,0.3)',
    borderColor: 'rgba(244,63,94,0.45)',
  },
  logoutBtnText: {
    color: '#be123c',
    fontSize: 12,
    fontWeight: '600',
  },
});

module.exports = ProfileScreen;
