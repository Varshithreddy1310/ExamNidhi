import { useState, useEffect, useContext, useCallback, useRef } from 'react';
import axios from 'axios';
import { AuthContext } from '../context/AuthContext';
import { Trash2, Upload, Sparkles, RefreshCw, CheckCircle, AlertCircle, Clock } from 'lucide-react';

function AdminPanel() {
  const { backendUrl } = useContext(AuthContext);
  const [papers, setPapers] = useState([]);
  const [pendingPapers, setPendingPapers] = useState([]);
  const [loading, setLoading] = useState(true);

  // Form State
  const [title, setTitle] = useState('');
  const [year, setYear] = useState('');
  const [academicYear, setAcademicYear] = useState('1st Year');
  const [branch, setBranch] = useState('Computer Science');
  const [semester, setSemester] = useState('Sem 1');
  const [subject, setSubject] = useState('');
  const [file, setFile] = useState(null);

  // AI Processing State
  const [processingIds, setProcessingIds] = useState(new Set());
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [aiActionMessage, setAiActionMessage] = useState('');
  const pollTimerRef = useRef(null);

  // Cascading Logic Constants
  const MOCK_BRANCHES = [
    "Computer Science",
    "Electronics and Communication Engineering",
    "Electrical Engineering",
    "Mechanical Engineering",
    "Civil Engineering",
    "Mathematics and Data Science"
  ];

  const MOCK_SUBJECTS = {
    "Sem 1": ["Mathematics I", "Physics", "Electrical Engineering", "Engineering Graphics", "Data Structures"],
    "Sem 2": ["Mathematics II", "Chemistry", "C Programming", "English Communication"],
    "Sem 3": ["Data Structures", "Digital Logic", "Object Oriented Programming", "Discrete Mathematics"],
    "Sem 4": ["Fundamental of Entrepreneurship", "Software Engineering", "Computer System Organization", "Theory of Computation", "Data Communication", "Algorithm Design and Analysis"],
    "Sem 5": ["Operating Systems", "Data Science", "Data Warehousing & Mining", "Computer Networks", "Statistical Models for Data Interpretation and Analysis", "Artificial Intelligence"],
    "Sem 6": ["Artificial Intelligence", "Compiler Design", "Machine Learning", "Information Security"],
    "Sem 7": ["Cloud Computing", "Internet of Things", "Big Data Analytics", "Data Mining"],
    "Sem 8": ["Blockchain Technology", "Deep Learning", "Cyber Security", "Project Work"]
  };

  const getExpectedSemesters = (y) => {
    if (y === "1st Year") return ["Sem 1", "Sem 2"];
    if (y === "2nd Year") return ["Sem 3", "Sem 4"];
    if (y === "3rd Year") return ["Sem 5", "Sem 6"];
    if (y === "4th Year") return ["Sem 7", "Sem 8"];
    return [];
  };

  const availableSemesters = getExpectedSemesters(academicYear);
  const availableSubjects = MOCK_SUBJECTS[semester] || [];

  const handleYearChange = (e) => {
    const val = e.target.value;
    setAcademicYear(val);
    const sems = getExpectedSemesters(val);
    if (sems.length > 0) {
      setSemester(sems[0]);
      setSubject(MOCK_SUBJECTS[sems[0]]?.[0] || '');
    }
  };

  const handleSemChange = (e) => {
    const val = e.target.value;
    setSemester(val);
    setSubject(MOCK_SUBJECTS[val]?.[0] || '');
  };

  useEffect(() => {
    if (!subject) {
      const subjects = MOCK_SUBJECTS[semester] || [];
      if (subjects.length > 0) {
        setSubject(subjects[0]);
      }
    }
  }, [semester, subject]);

  const fetchPapers = useCallback(async () => {
    try {
      const [papersRes, pendingRes] = await Promise.all([
        axios.get(`${backendUrl}/papers/all`),
        axios.get(`${backendUrl}/papers/pending`)
      ]);
      setPapers(papersRes.data);
      setPendingPapers(pendingRes.data);

      // Synchronize processingIds with real database state
      setProcessingIds(prev => {
        const next = new Set();
        for (const id of prev) {
          const match = papersRes.data.find(p => p._id === id);
          if (match && match.aiStatus === 'processing') {
            next.add(id);
          }
        }
        return next;
      });

      if (!papersRes.data.some(p => p.aiStatus === 'processing')) {
        setBulkProcessing(false);
      }
    } catch (error) {
      console.error('fetchPapers error:', error);
    } finally {
      setLoading(false);
    }
  }, [backendUrl]);

  useEffect(() => {
    fetchPapers();
  }, [fetchPapers]);

  // Polling setup: poll every 4 seconds only if any paper is actively processing
  useEffect(() => {
    const hasProcessing = papers.some(p => p.aiStatus === 'processing') || processingIds.size > 0 || bulkProcessing;

    if (hasProcessing) {
      if (!pollTimerRef.current) {
        pollTimerRef.current = setInterval(() => {
          fetchPapers();
        }, 4000);
      }
    } else {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    }

    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [papers, processingIds, bulkProcessing, fetchPapers]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) return alert('Please select a file');

    const formData = new FormData();
    formData.append('title', title);
    formData.append('subject', subject);
    formData.append('year', year);
    formData.append('academicYear', academicYear);
    formData.append('branch', branch);
    formData.append('semester', semester);
    formData.append('pdf', file);

    try {
      await axios.post(`${backendUrl}/papers/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      alert('Upload successful');
      setTitle(''); setSubject(''); setYear(''); setFile(null);
      setAcademicYear('1st Year'); setBranch('Computer Science'); setSemester('Sem 1');
      fetchPapers();
    } catch (error) {
      console.error('Upload error:', error);
      const serverMsg = error.response?.data?.error || error.message || 'Upload failed';
      alert(`Upload failed: ${serverMsg}`);
    }
  };

  const handleDelete = async (id, isPending = false) => {
    if (!window.confirm("Are you sure you want to permanently delete this paper?")) return;
    try {
      await axios.delete(`${backendUrl}/papers/delete/${id}`);
      if (isPending) {
        setPendingPapers(pendingPapers.filter(p => p._id !== id));
      } else {
        setPapers(papers.filter(p => p._id !== id));
      }
    } catch (error) {
      console.error('Delete error', error);
      alert('Failed to delete paper');
    }
  };

  const handleApprove = async (id) => {
    try {
      await axios.put(`${backendUrl}/papers/verify/${id}`);
      alert('Paper approved successfully!');
      fetchPapers();
    } catch (error) {
      console.error('Approve error', error);
      alert('Failed to approve paper');
    }
  };

  // AI Processing Handlers
  const handleProcessPaper = async (paperId, force = false) => {
    try {
      setProcessingIds(prev => new Set(prev).add(paperId));
      setAiActionMessage('Initiating AI extraction...');
      
      const res = await axios.post(`${backendUrl}/ai/papers/${paperId}/process`, { force });
      setAiActionMessage(res.data.message || 'Processing in progress...');
      
      // Update local state to reflect processing status immediately
      setPapers(prev => prev.map(p => p._id === paperId ? { ...p, aiStatus: 'processing' } : p));
    } catch (error) {
      console.error('AI processing error:', error);
      alert(error.response?.data?.error || 'Failed to start AI processing');
    } finally {
      setTimeout(() => setAiActionMessage(''), 4000);
    }
  };

  const handleProcessAll = async () => {
    if (!window.confirm("Start processing all unprepared approved papers? This runs sequentially in the background.")) return;
    try {
      setBulkProcessing(true);
      setAiActionMessage('Bulk preparation started...');
      const res = await axios.post(`${backendUrl}/ai/papers/process-all`);
      setAiActionMessage(res.data.message || 'Bulk processing started');
      fetchPapers();
    } catch (error) {
      console.error('Bulk processing error:', error);
      alert(error.response?.data?.error || 'Failed to start bulk processing');
    } finally {
      setTimeout(() => setAiActionMessage(''), 5000);
    }
  };

  return (
    <div>
      <h1>Admin Control Panel</h1>

      {/* AI Free Tier Privacy Notice */}
      <div className="glass-panel" style={{ 
        padding: '0.8rem 1.2rem', 
        marginBottom: '2rem', 
        borderLeft: '4px solid var(--accent-primary)',
        fontSize: '0.9rem',
        color: 'var(--text-secondary)'
      }}>
        <strong>AI Features Notice:</strong> Question extraction and doubt chat run on Google Gemini free tier. Unapproved papers are strictly excluded from AI. Content submitted is subject to Google free-tier terms.
      </div>

      {aiActionMessage && (
        <div className="glass-panel" style={{
          padding: '0.8rem 1.2rem',
          marginBottom: '1.5rem',
          backgroundColor: 'rgba(72, 202, 228, 0.1)',
          border: '1px solid var(--accent-secondary)',
          color: 'var(--accent-secondary)'
        }}>
          {aiActionMessage}
        </div>
      )}
      
      <div className="glass-panel" style={{ marginBottom: '3rem', maxWidth: '600px' }}>
        <h2>Upload New PYQ</h2>
        <form onSubmit={handleUpload}>
          <div className="form-group">
            <label>Paper Title</label>
            <input className="input-glass" type="text" value={title} onChange={e => setTitle(e.target.value)} required placeholder="Midterm Fall 2025" />
          </div>
          <div className="form-group" style={{ display: 'flex', gap: '1rem' }}>
            <div style={{ flex: 1 }}>
              <label>Branch</label>
              <select className="input-glass" value={branch} onChange={e => setBranch(e.target.value)} required>
                {MOCK_BRANCHES.map(b => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label>Academic Year</label>
              <select className="input-glass" value={academicYear} onChange={handleYearChange} required>
                <option value="1st Year">1st Year</option>
                <option value="2nd Year">2nd Year</option>
                <option value="3rd Year">3rd Year</option>
                <option value="4th Year">4th Year</option>
              </select>
            </div>
          </div>

          <div className="form-group" style={{ display: 'flex', gap: '1rem' }}>
            <div style={{ flex: 1 }}>
              <label>Semester</label>
              <select className="input-glass" value={semester} onChange={handleSemChange} required>
                {availableSemesters.map(sem => (
                  <option key={sem} value={sem}>{sem}</option>
                ))}
              </select>
            </div>
            <div style={{ flex: 2 }}>
              <label>Subject</label>
              <select className="input-glass" value={subject} onChange={e => setSubject(e.target.value)} required>
                {availableSubjects.map(sub => (
                  <option key={sub} value={sub}>{sub}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="form-group">
            <label>Year</label>
            <input className="input-glass" type="number" value={year} onChange={e => setYear(e.target.value)} required placeholder="2025" />
          </div>
          <div className="form-group">
            <label>PDF File</label>
            <input className="input-glass" type="file" accept="application/pdf" onChange={e => setFile(e.target.files[0])} required style={{ border: 'none', padding: '10px 0' }} />
          </div>
          <button type="submit" className="btn-primary">
            <Upload size={18} /> Upload Document
          </button>
        </form>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <h2>Manage Existing Papers</h2>
        <button 
          onClick={handleProcessAll} 
          disabled={bulkProcessing}
          className="btn-primary" 
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Sparkles size={18} /> {bulkProcessing ? 'Preparing Papers...' : 'Prepare All Unprepared for AI'}
        </button>
      </div>

      <div className="grid-cols-auto">
        {papers.map(paper => {
          const isProcessing = paper.aiStatus === 'processing' || processingIds.has(paper._id);
          const isReady = paper.aiStatus === 'ready';
          const isFailed = paper.aiStatus === 'failed';

          return (
            <div key={paper._id} className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <h3>{paper.title}</h3>
                  {/* AI Status Badge */}
                  <span style={{
                    fontSize: '0.75rem',
                    padding: '3px 8px',
                    borderRadius: '12px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    whiteSpace: 'nowrap',
                    background: isReady ? 'rgba(40, 167, 69, 0.15)' : isProcessing ? 'rgba(255, 193, 7, 0.15)' : isFailed ? 'rgba(220, 53, 69, 0.15)' : 'rgba(108, 117, 125, 0.15)',
                    color: isReady ? 'var(--success-color)' : isProcessing ? '#ffc107' : isFailed ? 'var(--danger-color)' : 'var(--text-secondary)',
                    border: `1px solid ${isReady ? 'var(--success-color)' : isProcessing ? '#ffc107' : isFailed ? 'var(--danger-color)' : 'rgba(108, 117, 125, 0.3)'}`
                  }}>
                    {isReady && <><CheckCircle size={12} /> Ready ({paper.aiQuestionCount || 0} Qs)</>}
                    {isProcessing && <><Clock size={12} /> Processing...</>}
                    {isFailed && <><AlertCircle size={12} /> Failed</>}
                    {!isReady && !isProcessing && !isFailed && <>Not Prepared</>}
                  </span>
                </div>
                <p style={{ color: 'var(--text-secondary)', marginTop: '4px' }}>
                  {paper.academicYear} | {paper.branch || 'Computer Science'} | {paper.semester} | {paper.subject} | {paper.year}
                </p>
                {isFailed && paper.aiError && (
                  <p style={{ color: 'var(--danger-color)', fontSize: '0.8rem', marginTop: '4px' }}>
                    Error: {paper.aiError}
                  </p>
                )}
                {isReady && paper.aiProcessedAt && (
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginTop: '2px' }}>
                    Prepared {new Date(paper.aiProcessedAt).toLocaleDateString()} ({paper.aiMethod === 'vision' ? 'Multimodal' : 'Text-Parsed'})
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: 'auto' }}>
                <a 
                  href={paper.fileUrl.startsWith('http') 
                      ? paper.fileUrl 
                      : `${backendUrl.replace('/api', '')}/${paper.fileUrl.replace(/\\/g, '/')}`} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  download={`${paper.title}.pdf`}
                  className="btn-primary" 
                  style={{ textDecoration: 'none', padding: '6px 12px', fontSize: '0.85rem' }}
                >
                  View PDF
                </a>

                {/* AI Controls */}
                {!isReady && !isProcessing && (
                  <button 
                    onClick={() => handleProcessPaper(paper._id, false)} 
                    className="btn-primary"
                    style={{ padding: '6px 12px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Sparkles size={14} /> Prepare for AI
                  </button>
                )}

                {isFailed && !isProcessing && (
                  <button 
                    onClick={() => handleProcessPaper(paper._id, true)} 
                    className="btn-primary"
                    style={{ padding: '6px 12px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '4px', background: 'var(--danger-color)' }}
                  >
                    <RefreshCw size={14} /> Retry
                  </button>
                )}

                {isReady && !isProcessing && (
                  <button 
                    onClick={() => {
                      if (window.confirm(`Re-process questions for "${paper.title}"?`)) {
                        handleProcessPaper(paper._id, true);
                      }
                    }} 
                    className="btn-primary"
                    style={{ padding: '6px 12px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '4px', background: 'transparent', border: '1px solid var(--accent-primary)', color: 'var(--text-primary)' }}
                  >
                    <RefreshCw size={14} /> Re-process
                  </button>
                )}

                <button 
                  onClick={() => handleDelete(paper._id, false)} 
                  className="btn-primary btn-danger" 
                  style={{ padding: '6px 12px', fontSize: '0.85rem' }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          );
        })}
        {papers.length === 0 && !loading && <p>No papers uploaded yet.</p>}
      </div>

      <div style={{ marginTop: '4rem' }}>
        <h2>Pending Student Contributions</h2>
        <div className="grid-cols-auto">
          {pendingPapers.map(paper => (
            <div key={paper._id} className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', border: '1px solid var(--accent-primary)' }}>
              <div>
                <h3 style={{ color: 'var(--accent-primary)' }}>{paper.title}</h3>
                <p style={{ color: 'var(--text-secondary)' }}>{paper.academicYear} | {paper.branch || 'Computer Science'} | {paper.semester} | {paper.subject} | {paper.year}</p>
                {paper.contributorName && (
                  <p style={{ fontSize: '0.9rem', marginTop: '0.5rem' }}>
                    <strong>Submitted by:</strong> {paper.contributorName} {paper.scholarNumber ? `(${paper.scholarNumber})` : ''}
                  </p>
                )}
              </div>
              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <a 
                  href={paper.fileUrl.startsWith('http') 
                      ? paper.fileUrl 
                      : `${backendUrl.replace('/api', '')}/${paper.fileUrl.replace(/\\/g, '/')}`} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  download={`${paper.title}.pdf`}
                  className="btn-primary" 
                  style={{ textDecoration: 'none', background: 'transparent', border: '1px solid var(--accent-primary)', color: 'var(--text-primary)' }}
                >
                  View PDF
                </a>
                <button onClick={() => handleApprove(paper._id)} className="btn-primary" style={{ background: 'var(--success-color)' }}>
                  Approve
                </button>
                <button onClick={() => handleDelete(paper._id, true)} className="btn-primary btn-danger" style={{ alignSelf: 'flex-start' }}>
                  <Trash2 size={18} />
                </button>
              </div>
            </div>
          ))}
          {pendingPapers.length === 0 && !loading && <p>No pending papers to review.</p>}
        </div>
      </div>
    </div>
  );
}

export default AdminPanel;
