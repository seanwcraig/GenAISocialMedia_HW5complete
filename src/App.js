import { useState } from 'react';
import Auth from './components/Auth';
import Chat from './components/Chat';
import './App.css';

function App() {
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem('chatapp_user');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed.username === 'string' ? parsed : { username: raw, firstName: '', lastName: '' };
    } catch {
      const u = localStorage.getItem('chatapp_user');
      return u ? { username: u, firstName: '', lastName: '' } : null;
    }
  });

  const handleLogin = (userObj) => {
    const u = { username: userObj.username, firstName: userObj.firstName || '', lastName: userObj.lastName || '' };
    localStorage.setItem('chatapp_user', JSON.stringify(u));
    setUser(u);
  };

  const handleLogout = () => {
    localStorage.removeItem('chatapp_user');
    setUser(null);
  };

  if (user) {
    return <Chat user={user} onLogout={handleLogout} />;
  }
  return <Auth onLogin={handleLogin} />;
}

export default App;
