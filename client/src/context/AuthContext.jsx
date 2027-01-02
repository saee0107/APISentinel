import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getCurrentUser, loginAccount, registerAccount, updateCurrentUser } from "../services/auth";
import { clearAuthToken, readAuthToken, writeAuthToken } from "../utils/authToken";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const endSession = useCallback(() => {
    clearAuthToken();
    setUser(null);
  }, []);

  useEffect(() => {
    let active = true;
    const token = readAuthToken();
    const onExpired = () => { if (active) setUser(null); };
    window.addEventListener("apisentinel:session-expired", onExpired);
    if (!token) setLoading(false);
    else getCurrentUser().then((currentUser) => { if (active) setUser(currentUser); }).catch(() => { if (active) endSession(); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; window.removeEventListener("apisentinel:session-expired", onExpired); };
  }, [endSession]);

  const establishSession = useCallback((result) => {
    if (!result?.token || !result?.user) throw new Error("The server returned an incomplete authentication response.");
    writeAuthToken(result.token);
    setUser(result.user);
    return result.user;
  }, []);
  const login = useCallback(async (credentials) => establishSession(await loginAccount(credentials)), [establishSession]);
  const register = useCallback(async (details) => establishSession(await registerAccount(details)), [establishSession]);
  const logout = useCallback(() => endSession(), [endSession]);
  const saveUser = useCallback(async (updates) => {
    const currentUser = await updateCurrentUser(updates);
    setUser(currentUser);
    return currentUser;
  }, []);
  const value = useMemo(() => ({ user, loading, isAuthenticated: Boolean(user), login, register, logout, saveUser }), [user, loading, login, register, logout, saveUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
