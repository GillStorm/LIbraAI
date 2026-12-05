import React, { useState } from 'react';
import { LogIn, UserPlus, GraduationCap, Shield, BookOpen } from 'lucide-react';
import Modal from './ui/Modal';
import { AlertBanner } from './ui/StateFeedback';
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isRegister) {
        await register({ name, email, password, role, department });
      }
      const authData = await login(email, password);
      onAuthSuccess(authData);
      onClose();
    } catch (err) {
      setError(err.message || 'Authentication failed.');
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
      setError(err.message || 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
      title={isRegister ? 'Create Academic Account' : 'Sign in to LibraAI'}
      subtitle={
        isRegister
          ? 'Register for borrowing privileges, saved papers, and AI discovery.'
          : 'Access loans, holds, bookmarks, and personalized recommendations.'
      }
    >
      <div>
        {!isRegister && (
          <div
            style={{
              marginBottom: '18px',
              padding: '12px',
              background: 'var(--bg-surface-subtle)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-subtle)'
            }}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Demo Accounts
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleQuickLogin('student@libra.ai', 'student123')}
                disabled={loading}
              >
                <BookOpen size={13} />
                Alice (Student)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleQuickLogin('faculty@libra.ai', 'faculty123')}
                disabled={loading}
              >
                <GraduationCap size={13} />
                Prof. Turing (Faculty)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleQuickLogin('admin@libra.ai', 'admin123')}
                disabled={loading}
              >
                <Shield size={13} />
                Admin Librarian
              </button>
            </div>
          </div>
        )}

        <AlertBanner type="error" message={error} onDismiss={() => setError('')} />

        <form onSubmit={handleSubmit}>
          {isRegister && (
            <>
              <div className="form-group">
                <label className="form-label" htmlFor="auth-name">Full Name</label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  className="form-control"
                  placeholder="e.g. Aarush Garg"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="form-grid-2">
                <div className="form-group">
                  <label className="form-label" htmlFor="auth-role">Academic Role</label>
                  <select
                    id="auth-role"
                    className="form-control"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                  >
                    <option value="student">Student</option>
                    <option value="faculty">Faculty / Researcher</option>
                    <option value="librarian">Librarian</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="auth-dept">Department</label>
                  <input
                    id="auth-dept"
                    type="text"
                    className="form-control"
                    placeholder="e.g. Computer Science"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="auth-email">Email Address</label>
            <input
              id="auth-email"
              type="email"
              required
              className="form-control"
              placeholder="name@institution.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              required
              className="form-control"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '6px' }} disabled={loading}>
            {isRegister ? <UserPlus size={15} /> : <LogIn size={15} />}
            {loading ? 'Authenticating...' : isRegister ? 'Create Account & Sign In' : 'Sign In'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '16px', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
          {isRegister ? (
            <>
              Already have an account?{' '}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '2px 6px', color: 'var(--color-ai)' }}
                onClick={() => {
                  setIsRegister(false);
                  setError('');
                }}
              >
                Sign in
              </button>
            </>
          ) : (
            <>
              New to LibraAI?{' '}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '2px 6px', color: 'var(--color-ai)' }}
                onClick={() => {
                  setIsRegister(true);
                  setError('');
                }}
              >
                Register an account
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
