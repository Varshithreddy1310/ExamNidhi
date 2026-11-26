import { useState, useEffect, useContext } from 'react';
import axios from 'axios';
import { AuthContext } from '../context/AuthContext';
import { 
  Calendar, Clock, CheckSquare, Square, Trash2, Plus, 
  ExternalLink, Sparkles, BookOpen, AlertCircle, ArrowRight,
  BarChart2, RefreshCw
} from 'lucide-react';
import './Planner.css';

export default function Planner() {
  const { backendUrl } = useContext(AuthContext);

  // Plans state
  const [plans, setPlans] = useState([]);
  const [activePlanId, setActivePlanId] = useState(null);
  const [currentPlan, setCurrentPlan] = useState(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Available subjects from filters
  const [availableSubjects, setAvailableSubjects] = useState([]);
  const [availableBranches, setAvailableBranches] = useState([]);
  const [availableSemesters, setAvailableSemesters] = useState([]);

  // Form state
  const [formTitle, setFormTitle] = useState('');
  const [formExamDate, setFormExamDate] = useState('');
  const [selectedSubjects, setSelectedSubjects] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('');
  const [formHours, setFormHours] = useState(3);
  const [includeRevision, setIncludeRevision] = useState(true);

  // Load initial filters and saved plans
  useEffect(() => {
    loadFiltersAndPlans();
  }, [backendUrl]);

  const loadFiltersAndPlans = async () => {
    try {
      setLoading(true);
      const [filterRes, plansRes] = await Promise.all([
        axios.get(`${backendUrl}/ai/filters`),
        axios.get(`${backendUrl}/planner`)
      ]);
      setAvailableSubjects(filterRes.data.subjects || []);
      setAvailableBranches(filterRes.data.branches || []);
      setAvailableSemesters(filterRes.data.semesters || []);
      setPlans(plansRes.data || []);

      if (plansRes.data && plansRes.data.length > 0) {
        loadSinglePlan(plansRes.data[0]._id);
      }
    } catch (err) {
      console.error('Failed to load planner data:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadSinglePlan = async (id) => {
    try {
      setLoading(true);
      setErrorMsg('');
      const res = await axios.get(`${backendUrl}/planner/${id}`);
      setCurrentPlan(res.data);
      setActivePlanId(id);
    } catch (err) {
      console.error('Failed to load plan:', err);
      setErrorMsg('Could not load plan details.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePlan = async (e) => {
    e.preventDefault();
    if (!formExamDate) {
      alert('Please select an exam date.');
      return;
    }
    if (selectedSubjects.length === 0) {
      alert('Please select at least one subject.');
      return;
    }

    try {
      setCreating(true);
      setErrorMsg('');
      const res = await axios.post(`${backendUrl}/planner`, {
        title: formTitle.trim() || undefined,
        examDate: formExamDate,
        subjects: selectedSubjects,
        filters: {
          branch: selectedBranch || undefined,
          semester: selectedSemester || undefined
        },
        hoursPerDay: Number(formHours),
        includeRevisionDay: includeRevision
      });

      setShowCreateModal(false);
      // Refresh list
      const plansRes = await axios.get(`${backendUrl}/planner`);
      setPlans(plansRes.data || []);
      // Load newly created plan
      setCurrentPlan(res.data);
      setActivePlanId(res.data._id);
    } catch (err) {
      console.error('Plan creation error:', err);
      alert(err.response?.data?.error || 'Failed to create plan.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleItem = async (itemId) => {
    if (!currentPlan) return;
    try {
      const res = await axios.patch(`${backendUrl}/planner/${currentPlan._id}/items/${itemId}`);
      // Optimistically update currentPlan state
      setCurrentPlan(prev => {
        if (!prev) return prev;
        const newDays = prev.days.map(d => ({
          ...d,
          items: d.items.map(it => it.itemId === itemId ? { ...it, done: res.data.done } : it)
        }));
        return { ...prev, days: newDays };
      });

      // Update progress in sidebar plans list
      setPlans(prev => prev.map(p => {
        if (p._id !== currentPlan._id) return p;
        const delta = res.data.done ? 1 : -1;
        const doneItems = Math.max(0, p.doneItems + delta);
        const progressPercent = p.totalItems > 0 ? Math.round((doneItems / p.totalItems) * 100) : 0;
        return { ...p, doneItems, progressPercent };
      }));
    } catch (err) {
      console.error('Toggle error:', err);
    }
  };

  const handleDeletePlan = async (e, id) => {
    e.stopPropagation();
    if (!window.confirm('Delete this study plan?')) return;
    try {
      await axios.delete(`${backendUrl}/planner/${id}`);
      const remaining = plans.filter(p => p._id !== id);
      setPlans(remaining);
      if (activePlanId === id) {
        if (remaining.length > 0) {
          loadSinglePlan(remaining[0]._id);
        } else {
          setCurrentPlan(null);
          setActivePlanId(null);
        }
      }
    } catch (err) {
      console.error('Failed to delete plan:', err);
    }
  };

  const handleSubjectToggle = (subj) => {
    setSelectedSubjects(prev => 
      prev.includes(subj) ? prev.filter(s => s !== subj) : [...prev, subj]
    );
  };

  // Calculate current plan progress
  const totalPlanItems = currentPlan?.days?.reduce((sum, d) => sum + (d.items?.length || 0), 0) || 0;
  const donePlanItems = currentPlan?.days?.reduce((sum, d) => sum + (d.items?.filter(it => it.done)?.length || 0), 0) || 0;
  const progressPercent = totalPlanItems > 0 ? Math.round((donePlanItems / totalPlanItems) * 100) : 0;

  return (
    <div className="planner-container">
      {/* Sidebar: Saved Plans */}
      <div className="planner-sidebar">
        <div className="planner-sidebar-header">
          <h3 style={{ fontSize: '1.1rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Calendar size={18} style={{ color: 'var(--accent-primary)' }} />
            Study Plans
          </h3>
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="new-plan-btn"
            title="Create new study plan"
          >
            <Plus size={16} /> New Plan
          </button>
        </div>

        <div className="plans-list">
          {plans.map(p => (
            <div 
              key={p._id}
              onClick={() => loadSinglePlan(p._id)}
              className={`plan-list-item ${activePlanId === p._id ? 'active' : ''}`}
            >
              <div style={{ flex: 1, overflow: 'hidden' }}>
                <div className="plan-item-title">{p.title}</div>
                <div className="plan-item-meta">
                  <span>{new Date(p.examDate).toLocaleDateString()}</span>
                  <span>{p.hoursPerDay}h/day</span>
                </div>
                {/* Mini progress bar */}
                <div className="mini-progress-bar">
                  <div 
                    className="mini-progress-fill" 
                    style={{ width: `${p.progressPercent}%` }} 
                  />
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {p.doneItems} of {p.totalItems} items ({p.progressPercent}%)
                </div>
              </div>

              <button 
                onClick={(e) => handleDeletePlan(e, p._id)}
                className="delete-plan-btn"
                title="Delete plan"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}

          {plans.length === 0 && (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', textAlign: 'center', marginTop: '1.5rem' }}>
              No study plans created yet. Click &quot;New Plan&quot; to build a PYQ-prioritized schedule!
            </p>
          )}
        </div>
      </div>

      {/* Main Area: Plan Schedule */}
      <div className="planner-main">
        {currentPlan ? (
          <div className="plan-detail-view">
            {/* Header Card */}
            <div className="plan-header-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h2 style={{ margin: '0 0 6px 0', fontSize: '1.4rem' }}>{currentPlan.title}</h2>
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    <span>Subjects: <strong>{currentPlan.subjects.join(', ')}</strong></span>
                    <span>Exam Date: <strong>{new Date(currentPlan.examDate).toLocaleDateString()}</strong></span>
                    <span>Daily Target: <strong>{currentPlan.hoursPerDay} hours/day</strong></span>
                  </div>
                </div>

                {/* Overall Progress Widget */}
                <div className="plan-progress-widget">
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: '4px' }}>
                    Overall Progress: {donePlanItems} of {totalPlanItems} items done
                  </div>
                  <div className="overall-progress-bar">
                    <div 
                      className="overall-progress-fill" 
                      style={{ width: `${progressPercent}%` }} 
                    />
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textAlign: 'right', marginTop: '3px' }}>
                    {progressPercent}% Complete
                  </div>
                </div>
              </div>

              {/* Optional Coach Note */}
              {currentPlan.coachNote && (
                <div className="coach-note-box">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, fontSize: '0.85rem', marginBottom: '4px', color: 'var(--accent-primary)' }}>
                    <Sparkles size={15} /> Strategy Tip:
                  </div>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                    {currentPlan.coachNote}
                  </p>
                </div>
              )}
            </div>

            {/* Day by Day Plan Schedule */}
            <div className="days-timeline">
              {currentPlan.days?.map((day, dIdx) => (
                <div key={dIdx} className="day-card">
                  <div className="day-header">
                    <div>
                      <span className="day-badge">Day {dIdx + 1}</span>
                      <strong style={{ marginLeft: '8px', fontSize: '0.95rem' }}>
                        {new Date(day.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                      </strong>
                    </div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Clock size={13} /> {day.totalMinutes} mins planned
                    </span>
                  </div>

                  <div className="day-items-list">
                    {day.items?.map((item) => (
                      <div 
                        key={item.itemId} 
                        className={`study-item-row ${item.done ? 'done' : ''}`}
                        onClick={() => handleToggleItem(item.itemId)}
                      >
                        <button className="item-checkbox" onClick={(e) => { e.stopPropagation(); handleToggleItem(item.itemId); }}>
                          {item.done ? <CheckSquare size={18} style={{ color: 'var(--success-color, #2ec4b6)' }} /> : <Square size={18} style={{ color: 'var(--text-secondary)' }} />}
                        </button>

                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <strong className="item-topic">{item.topic}</strong>
                            <span className="item-subject-badge">{item.subject}</span>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{item.minutes}m</span>
                          </div>

                          <div className="item-reason">
                            {item.reason}
                          </div>

                          {/* Linked Real PYQ Sources */}
                          {item.questionSources && item.questionSources.length > 0 && (
                            <div className="item-sources-row" onClick={e => e.stopPropagation()}>
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Linked PYQs:</span>
                              {item.questionSources.map((qs, qIdx) => (
                                qs.isAvailable ? (
                                  <a 
                                    key={qIdx}
                                    href={qs.sourceFileUrl?.startsWith('http') ? qs.sourceFileUrl : `${backendUrl.replace('/api', '')}/${qs.sourceFileUrl?.replace(/\\/g, '/')}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="item-source-chip"
                                    title={`View PDF: ${qs.subject} (${qs.examYear})`}
                                  >
                                    <ExternalLink size={10} /> {qs.examYear} {qs.questionNumber ? `Q${qs.questionNumber}` : ''}
                                  </a>
                                ) : (
                                  <span key={qIdx} className="item-source-chip unavailable" title="Source paper archived">
                                    Unavailable
                                  </span>
                                )
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}

                    {(!day.items || day.items.length === 0) && (
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '8px 0' }}>Rest / Buffer day.</p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Overflow / Not Scheduled notice */}
            {currentPlan.notScheduled && currentPlan.notScheduled.length > 0 && (
              <div className="not-scheduled-box">
                <AlertCircle size={16} />
                <span>
                  <strong>Topics not fitted in daily budget ({currentPlan.notScheduled.length}):</strong> {currentPlan.notScheduled.join(', ')}. Consider extending daily study hours or duration to cover them.
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="empty-planner-view">
            <BookOpen size={48} style={{ color: 'var(--accent-primary)', opacity: 0.7 }} />
            <h3>Smart Study Planner</h3>
            <p>Generate a day-by-day exam preparation schedule optimized by topic frequencies in past question papers.</p>
            <button 
              onClick={() => setShowCreateModal(true)} 
              className="new-chat-btn" 
              style={{ width: 'auto', padding: '0.7rem 1.5rem', marginTop: '1rem' }}
            >
              <Plus size={16} /> Create Study Plan
            </button>
          </div>
        )}
      </div>

      {/* Modal: Create Study Plan */}
      {showCreateModal && (
        <div className="ai-modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="ai-modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '600px' }}>
            <div className="ai-modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Calendar size={18} style={{ color: 'var(--accent-primary)' }} />
                Create Smart Study Plan
              </h3>
              <button className="close-modal-btn" onClick={() => setShowCreateModal(false)}>✕</button>
            </div>

            <form onSubmit={handleCreatePlan} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label className="form-label">Plan Title (Optional):</label>
                <input 
                  type="text" 
                  value={formTitle}
                  onChange={e => setFormTitle(e.target.value)}
                  placeholder="e.g., End Term CS Prep 2026"
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">Exam Start Date (Required):</label>
                <input 
                  type="date" 
                  value={formExamDate}
                  min={new Date(Date.now() + 86400000).toISOString().split('T')[0]}
                  onChange={e => setFormExamDate(e.target.value)}
                  required
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">Select Subjects (at least one):</label>
                <div className="subject-chips-container">
                  {availableSubjects.map(subj => (
                    <button
                      type="button"
                      key={subj}
                      onClick={() => handleSubjectToggle(subj)}
                      className={`subject-chip ${selectedSubjects.includes(subj) ? 'selected' : ''}`}
                    >
                      {subj}
                    </button>
                  ))}
                  {availableSubjects.length === 0 && (
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>No prepared subjects available yet.</p>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label">Study Hours / Day:</label>
                  <select 
                    value={formHours} 
                    onChange={e => setFormHours(Number(e.target.value))}
                    className="form-input"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(h => (
                      <option key={h} value={h}>{h} {h === 1 ? 'hour' : 'hours'}/day</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label">Branch & Semester (Optional):</label>
                  <select 
                    value={selectedSemester} 
                    onChange={e => setSelectedSemester(e.target.value)}
                    className="form-input"
                  >
                    <option value="">All Semesters</option>
                    {availableSemesters.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '0.2rem' }}>
                <input 
                  type="checkbox" 
                  id="revCheck" 
                  checked={includeRevision} 
                  onChange={e => setIncludeRevision(e.target.checked)}
                />
                <label htmlFor="revCheck" style={{ fontSize: '0.85rem', cursor: 'pointer', color: 'var(--text-primary)' }}>
                  Reserve final day for high-yield revision & repeat questions
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '1rem' }}>
                <button 
                  type="button" 
                  onClick={() => setShowCreateModal(false)}
                  className="header-action-btn"
                  style={{ background: 'transparent' }}
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={creating || selectedSubjects.length === 0 || !formExamDate}
                  className="new-chat-btn"
                  style={{ width: 'auto', margin: 0, padding: '0.6rem 1.4rem' }}
                >
                  {creating ? 'Building Plan...' : 'Generate Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

