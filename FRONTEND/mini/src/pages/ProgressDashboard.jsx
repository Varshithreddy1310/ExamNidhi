import { useState, useEffect, useContext } from 'react';
import axios from 'axios';
import { AuthContext } from '../context/AuthContext';
import { BookOpen } from 'lucide-react';
import './ProgressDashboard.css';

function ProgressDashboard() {
  const { backendUrl } = useContext(AuthContext);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchProgress = async () => {
      try {
        const res = await axios.get(`${backendUrl}/papers/progress`);
        setData(res.data);
      } catch (err) {
        console.error('Error fetching progress:', err);
        setError('Failed to load progress data.');
      } finally {
        setLoading(false);
      }
    };
    fetchProgress();
  }, [backendUrl]);

  if (loading) {
    return (
      <div className="progress-loading">
        <div className="progress-spinner" />
        <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Loading your progress...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="progress-empty-state">
        <div className="progress-empty-icon">⚠️</div>
        <div className="progress-empty-title">Something went wrong</div>
        <div className="progress-empty-text">{error}</div>
      </div>
    );
  }

  const { overall, subjects } = data;

  // No PYQs at all
  if (overall.total === 0) {
    return (
      <div className="progress-dashboard">
        <h1>Study Progress</h1>
        <div className="progress-empty-state">
          <div className="progress-empty-icon">📚</div>
          <div className="progress-empty-title">No PYQ Papers Available</div>
          <div className="progress-empty-text">
            There are no verified PYQ papers in the system yet. Check back later or ask your admin to upload papers.
          </div>
        </div>
      </div>
    );
  }

  const getBarFillClass = (pct) => {
    if (pct >= 70) return 'fill-high';
    if (pct >= 30) return 'fill-mid';
    return 'fill-low';
  };

  const getBadgeClass = (pct) => {
    if (pct === 100) return 'complete';
    if (pct > 0) return 'in-progress';
    return 'not-started';
  };

  const getBadgeLabel = (pct) => {
    if (pct === 100) return 'Done';
    if (pct > 0) return `${pct}%`;
    return 'Not Started';
  };

  return (
    <div className="progress-dashboard">
      <h1>Study Progress</h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
        Track your PYQ completion across all subjects.
      </p>

      {/* Overall Summary Card */}
      <div className="progress-overall-card">
        <div className="progress-overall-header">
          <div className="progress-overall-title">Overall Progress</div>
          <div className="progress-overall-percentage">{overall.percentage}%</div>
        </div>

        <div className="progress-overall-bar-track">
          <div
            className="progress-overall-bar-fill"
            style={{ width: `${overall.percentage}%` }}
          />
        </div>

        <div className="progress-stats-row">
          <div className="progress-stat-item">
            <div className="progress-stat-value">{overall.total}</div>
            <div className="progress-stat-label">Total PYQs</div>
          </div>
          <div className="progress-stat-item">
            <div className="progress-stat-value">{overall.completed}</div>
            <div className="progress-stat-label">Completed</div>
          </div>
          <div className="progress-stat-item">
            <div className="progress-stat-value">{overall.remaining}</div>
            <div className="progress-stat-label">Remaining</div>
          </div>
        </div>
      </div>

      {/* Summary line */}
      <p style={{
        textAlign: 'center',
        fontWeight: 700,
        fontSize: '1.1rem',
        color: 'var(--text-primary)',
        marginBottom: '2rem'
      }}>
        Overall Progress: {overall.completed} / {overall.total} PYQs Completed ({overall.percentage}%)
      </p>

      {/* Subject-wise Section */}
      <div className="progress-section-header">
        <span className="section-icon"><BookOpen size={20} /></span>
        Subject-wise Progress
      </div>

      {subjects.length === 0 ? (
        <div className="progress-empty-state">
          <div className="progress-empty-icon">📊</div>
          <div className="progress-empty-title">No Subjects Found</div>
          <div className="progress-empty-text">
            No subjects with PYQ papers are available yet.
          </div>
        </div>
      ) : (
        <div className="progress-subjects-grid">
          {subjects.map((subj, index) => (
            <div
              key={subj.subject}
              className="progress-subject-card"
              style={{ animationDelay: `${index * 0.06}s` }}
            >
              <div className="progress-subject-top">
                <div className="progress-subject-name">{subj.subject}</div>
                <div className={`progress-subject-badge ${getBadgeClass(subj.percentage)}`}>
                  {getBadgeLabel(subj.percentage)}
                </div>
              </div>

              <div className="progress-subject-bar-track">
                <div
                  className={`progress-subject-bar-fill ${getBarFillClass(subj.percentage)}`}
                  style={{ width: `${subj.percentage}%` }}
                />
              </div>

              <div className="progress-subject-meta">
                <span>{subj.completed} / {subj.total} completed</span>
                <span>{subj.remaining} remaining</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default ProgressDashboard;
