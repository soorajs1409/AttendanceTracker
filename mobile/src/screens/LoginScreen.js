const React = require('react');
const { useState } = React;
const {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} = require('react-native');
const { loginUser } = require('../api');

function LoginScreen({ theme = 'light', onToggleTheme, onLoginSuccess }) {
  const isDark = theme === 'dark';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function handleLogin() {
    setError(null);
    if (!username.trim() || !password) {
      setError('Please enter your username and password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await loginUser({ username, password });
      if (onLoginSuccess) {
        onLoginSuccess(result);
      }
    } catch (err) {
      setError(err.message || 'Invalid username or password');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.outer, isDark && styles.outerDark]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {onToggleTheme && (
        <TouchableOpacity
          style={[styles.themeToggle, isDark && styles.themeToggleDark]}
          onPress={onToggleTheme}
        >
          <Text
            style={[
              styles.themeToggleText,
              isDark && styles.textPrimaryDark,
            ]}
          >
            {isDark ? 'Light' : 'Dark'}
          </Text>
        </TouchableOpacity>
      )}

      <View style={[styles.card, isDark && styles.cardDark]}>
        <View style={styles.brandCenter}>
          <View style={[styles.logoBadge, isDark && styles.logoBadgeDark]}>
            <Text style={[styles.logoText, isDark && styles.logoTextDark]}>
              AT
            </Text>
          </View>
          <Text style={[styles.title, isDark && styles.textPrimaryDark]}>
            Attendance Tracker
          </Text>
          <Text style={[styles.subtitle, isDark && styles.textSecondaryDark]}>
            Sign in to access your workspace
          </Text>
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
            Password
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
          placeholder="••••••••"
          placeholderTextColor="#71717a"
          onSubmitEditing={handleLogin}
        />

        {error && (
          <View style={[styles.errorBox, isDark && styles.errorBoxDark]}>
            <Text
              style={[
                styles.errorText,
                isDark && { color: '#fda4af' },
              ]}
            >
              {error}
            </Text>
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.signInBtn,
            isDark && styles.signInBtnDark,
            submitting && styles.disabledBtn,
          ]}
          onPress={handleLogin}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator
              color={isDark ? '#09090b' : '#ffffff'}
              size="small"
            />
          ) : (
            <Text
              style={[
                styles.signInBtnText,
                isDark && styles.signInBtnTextDark,
              ]}
            >
              Sign In
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    backgroundColor: '#fafafa',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    position: 'relative',
  },
  outerDark: {
    backgroundColor: '#09090b',
  },
  themeToggle: {
    position: 'absolute',
    top: 14,
    right: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#e4e4e7',
    backgroundColor: '#ffffff',
  },
  themeToggleDark: {
    borderColor: '#27272a',
    backgroundColor: '#18181b',
  },
  themeToggleText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#3f3f46',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#ffffff',
    borderRadius: 8,
    padding: 24,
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
  brandCenter: {
    alignItems: 'center',
    marginBottom: 22,
  },
  logoBadge: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#18181b',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  logoBadgeDark: {
    backgroundColor: '#f4f4f5',
  },
  logoText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: 0.6,
  },
  logoTextDark: {
    color: '#09090b',
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: '#18181b',
  },
  subtitle: {
    fontSize: 12,
    color: '#71717a',
    marginTop: 4,
    textAlign: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    color: '#3f3f46',
    marginBottom: 6,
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
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#18181b',
    marginBottom: 14,
  },
  inputDark: {
    backgroundColor: '#09090b',
    borderColor: '#3f3f46',
    color: '#f4f4f5',
  },
  errorBox: {
    backgroundColor: '#fff1f2',
    borderWidth: 1,
    borderColor: '#fecdd3',
    borderRadius: 6,
    padding: 10,
    marginBottom: 12,
  },
  errorBoxDark: {
    backgroundColor: 'rgba(136,19,55,0.3)',
    borderColor: 'rgba(244,63,94,0.45)',
  },
  errorText: {
    color: '#be123c',
    fontSize: 12,
    fontWeight: '500',
  },
  signInBtn: {
    backgroundColor: '#18181b',
    borderRadius: 6,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  signInBtnDark: {
    backgroundColor: '#f4f4f5',
  },
  signInBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  signInBtnTextDark: {
    color: '#09090b',
  },
  disabledBtn: {
    opacity: 0.6,
  },
});

module.exports = LoginScreen;
