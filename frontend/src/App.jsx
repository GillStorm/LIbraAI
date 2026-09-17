import { useState } from 'react';
import { semanticSearch } from './api';
import './index.css';

function App() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    
    setLoading(true);
    setError('');
    
    try {
      // Simulate login for MVP or hit the public semantic search
      const data = await semanticSearch(query);
      setResults(data);
    } catch (err) {
      setError('Failed to fetch results. Make sure backend is running.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-container">
      <header className="header">
        <h1>LibraAI</h1>
        <p style={{ color: 'var(--text-secondary)' }}>Intelligent Library & Research Knowledge System</p>
      </header>

      <form onSubmit={handleSearch} className="search-container">
        <input 
          type="text" 
          className="search-input"
          placeholder="Ask a research question... (e.g., How does CNN detect plant diseases?)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="search-btn" disabled={loading}>
          {loading ? 'Searching...' : 'Search'}
        </button>
      </form>
      
      {error && <div style={{ color: '#ef4444', textAlign: 'center', marginBottom: '20px' }}>{error}</div>}

      <div className="grid-container">
        {results.map((result, idx) => (
          <div key={idx} className="card glass-panel">
            <span className="similarity-badge">
              {(result.similarity_score * 100).toFixed(1)}% Match
            </span>
            <h3>{result.paper.title}</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              Published: {result.paper.year}
            </p>
            <p style={{ fontSize: '0.95rem', lineHeight: '1.6' }}>
              {result.paper.abstract.substring(0, 150)}...
            </p>
          </div>
        ))}
      </div>
      
      {results.length === 0 && !loading && !error && (
        <div style={{ textAlign: 'center', color: 'var(--text-secondary)', marginTop: '40px' }}>
          <div className="glass-panel" style={{ display: 'inline-block' }}>
            <h2>Welcome to LibraAI</h2>
            <p>Try searching for a topic to see AI semantic search in action.</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
