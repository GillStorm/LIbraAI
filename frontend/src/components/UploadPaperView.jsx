import React, { useState } from 'react';
import { uploadPaper } from '../api';

export default function UploadPaperView({ user, setActiveTab }) {
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [abstract, setAbstract] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [doi, setDoi] = useState('');
  const [accessLevel, setAccessLevel] = useState('PUBLIC');
  const [loading, setLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      if (!selected.name.toLowerCase().endsWith('.pdf')) {
        setErrorMsg('Please select a valid PDF document.');
        setFile(null);
        return;
      }
      if (selected.size > 25 * 1024 * 1024) {
        setErrorMsg('File size exceeds the 25MB maximum limit.');
        setFile(null);
        return;
      }
      setErrorMsg('');
      setFile(selected);
      if (!title) {
        setTitle(selected.name.replace(/\.[^/.]+$/, '').replace(/_/g, ' '));
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setErrorMsg('Please select a research paper PDF file to upload.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title);
      if (abstract) formData.append('abstract', abstract);
      formData.append('year', year.toString());
      if (doi) formData.append('doi', doi);
      formData.append('access_level', accessLevel);

      const res = await uploadPaper(formData);
      setSuccessMsg(res.message);
      setFile(null);
      setTitle('');
      setAbstract('');
      setDoi('');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to upload research document.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto' }}>
      <div style={{ marginBottom: '24px', textAlign: 'center' }}>
        <h2 style={{ fontSize: '2rem', margin: '0 0 8px 0' }}>Deposit Research Publication</h2>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          Ingest preprints, journal articles, or theses. Automated text extraction, metadata indexing, and 384D semantic vector generation will be performed.
        </p>
      </div>

      {successMsg && (
        <div className="alert-banner alert-success" style={{ marginBottom: '20px' }}>
          <div>
            <strong>Success! </strong>
            <span>{successMsg}</span>
          </div>
          <button 
            className="btn-secondary" 
            style={{ fontSize: '0.8rem', padding: '4px 10px', marginLeft: '12px' }}
            onClick={() => setActiveTab('research')}
          >
            View in Repository →
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="alert-banner alert-error" style={{ marginBottom: '20px' }}>
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg('')} style={{ background: 'transparent', border: 'none', color: '#fca5a5', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="glass-panel">
        {/* PDF File Drag & Drop / Input */}
        <div className="form-group" style={{ marginBottom: '24px' }}>
          <label>Select PDF Document * (Max 25 MB)</label>
          <div 
            style={{
              border: '2px dashed var(--glass-border)',
              borderRadius: '14px',
              padding: '30px',
              textAlign: 'center',
              background: 'rgba(15,23,42,0.4)',
              cursor: 'pointer',
              transition: 'border-color 0.2s'
            }}
            onClick={() => document.getElementById('paper-file-input').click()}
          >
            <input 
              id="paper-file-input"
              type="file" 
              accept=".pdf" 
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <div style={{ fontSize: '2.4rem', marginBottom: '8px' }}>📄</div>
            <div style={{ fontWeight: 600, color: '#f8fafc', marginBottom: '4px' }}>
              {file ? file.name : 'Click to select or drop research paper PDF'}
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              {file ? `${(file.size / (1024 * 1024)).toFixed(2)} MB · Ready for ingestion` : 'Adobe Portable Document Format (.pdf)'}
            </div>
          </div>
        </div>

        <div className="form-group">
          <label>Paper Title *</label>
          <input
            type="text"
            required
            className="form-control"
            placeholder="e.g. Attention Mechanisms in Deep Neural Networks"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
          <div className="form-group">
            <label>Publication Year</label>
            <input
              type="number"
              className="form-control"
              value={year}
              onChange={(e) => setYear(parseInt(e.target.value) || 2026)}
            />
          </div>

          <div className="form-group">
            <label>Digital Object Identifier (DOI)</label>
            <input
              type="text"
              className="form-control"
              placeholder="e.g. 10.1145/3318464.3389700"
              value={doi}
              onChange={(e) => setDoi(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>Access Control Level</label>
            <select
              className="form-control"
              value={accessLevel}
              onChange={(e) => setAccessLevel(e.target.value)}
            >
              <option value="PUBLIC">PUBLIC (Open to all)</option>
              <option value="CAMPUS_ONLY">CAMPUS_ONLY (RVCE Authenticated Users)</option>
              <option value="RESTRICTED">RESTRICTED (Faculty & Admin Only)</option>
              <option value="METADATA_ONLY">METADATA_ONLY (Abstract only)</option>
            </select>
          </div>
        </div>

        <div className="form-group">
          <label>Abstract / Executive Summary (Optional — Auto-extracted if blank)</label>
          <textarea
            className="form-control"
            rows="4"
            placeholder="Paste paper abstract or leave blank for automated PyMuPDF extraction..."
            value={abstract}
            onChange={(e) => setAbstract(e.target.value)}
          ></textarea>
        </div>

        <button 
          type="submit" 
          className="btn-primary" 
          style={{ width: '100%', padding: '14px', fontSize: '1rem', marginTop: '10px' }}
          disabled={loading || !file}
        >
          {loading ? 'Extracting Text & Generating 384D Embeddings...' : 'Deposit Document to Knowledge Base'}
        </button>
      </form>
    </div>
  );
}
