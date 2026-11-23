import React, { useState } from 'react';
import { login, register } from '../api';

export default function AuthModal({ isOpen, onClose, onAuthSuccess }) {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('student');
  const [department, setDepartment] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isRegister) {
        await register({ name, email, password, role, department });
        // Automatically login after registration
        const authData = await login(email, password);
        onAuthSuccess(authData);
      } else {
        const authData = await login(email, password);
        onAuthSuccess(authData);
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (demoEmail, demoPass) => {
    setError('');
    setLoading(true);
    try {
      const authData = await login(demoEmail, demoPass);
      onAuthSuccess(authData);
      onClose();
    } catch (err) {
      setError(err.message || 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content glass-panel" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>&times;</button>
        
        <h2 style={{ marginTop: 0, textAlign: 'center' }}>
          {isRegister ? 'Create LibraAI Account' : 'Welcome to LibraAI'}
        </h2>
        <p style={{ textAlign: 'center', color: 'var(--text-secondary)', marginBottom: '24px' }}>
          {isRegister ? 'Register for full library borrowing & research privileges' : 'Sign in to access your loans, reservations, and AI research tools'}
        </p>

        {/* Quick Demo Login Buttons */}
        {!isRegister && (
          <div style={{ marginBottom: '20px', padding: '14px', background: 'rgba(59, 130, 246, 0.1)', borderRadius: '12px', border: '1px solid rgba(59, 130, 246, 0.25)' }}>
            <div style={{ fontSize: '0.85rem', color: '#93c5fd', fontWeight: 600, marginBottom: '8px' }}>
              ⚡ Quick Demo Sign-In:
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button 
                type="button" 
                className="btn-secondary" 
                style={{ fontSize: '0.82rem', padding: '6px 12px' }}
                onClick={() => handleQuickLogin('student@libra.ai', 'student123')}
                disabled={loading}
              >
                👤 Alice (Student)
              </button>
              <button 
                type="button" 
                className="btn-secondary" 
                style={{ fontSize: '0.82rem', padding: '6px 12px' }}
                onClick={() => handleQuickLogin('faculty@libra.ai', 'faculty123')}
                disabled={loading}
              >
                🎓 Prof. Turing (Faculty)
              </button>
              <button 
                type="button" 
                className="btn-secondary" 
                style={{ fontSize: '0.82rem', padding: '6px 12px' }}
                onClick={() => handleQuickLogin('admin@libra.ai', 'admin123')}
                disabled={loading}
              >
                🛡️ Admin Librarian
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="alert-banner alert-error" style={{ marginBottom: '16px' }}>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {isRegister && (
            <>
              <div className="form-group">
                <label>Full Name</label>
                <input
                  type="text"
                  required
                  className="form-control"
                  placeholder="e.g. Aarush Garg"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Role</label>
                <select className="form-control" value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="student">Student</option>
                  <option value="faculty">Faculty / Researcher</option>
                  <option value="librarian">Librarian</option>
                </select>
              </div>

              <div className="form-group">
                <label>Department</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Computer Science & AI"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                />
              </div>
            </>
          )}

          <div className="form-group">
            <label>Email Address</label>
            <input
              type="email"
              required
              className="form-control"
              placeholder="e.g. student@libra.ai"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>Password</label>
            <input
              type="password"
              required
              className="form-control"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="btn-primary" style={{ width: '100%', marginTop: '12px' }} disabled={loading}>
            {loading ? 'Authenticating...' : isRegister ? 'Register & Sign In' : 'Sign In'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '18px', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
          {isRegister ? (
            <span>
              Already have an account?{' '}
              <a href="#login" style={{ color: 'var(--accent-color)', fontWeight: 600 }} onClick={(e) => { e.preventDefault(); setIsRegister(false); }}>
                Sign In
              </a>
            </span>
          ) : (
            <span>
              Don't have an account yet?{' '}
              <a href="#register" style={{ color: 'var(--accent-color)', fontWeight: 600 }} onClick={(e) => { e.preventDefault(); setIsRegister(true); }}>
                Register here
              </a>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
