import { useContext } from 'react';
import { Link } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import ProfileMenu from './ProfileMenu';

function Navbar() {
  const { user } = useContext(AuthContext);

  return (
    <nav className="navbar">
      <h2><Link to="/" style={{ textDecoration: 'none', color: 'inherit' }}>ExamNidhi</Link></h2>
      <div className="nav-links">
        {user ? (
          <>
            <Link to="/dashboard" className="nav-link">Dashboard</Link>
            <Link to="/ask-ai" className="nav-link" style={{ fontWeight: 600, color: 'var(--accent-secondary)' }}>
              Ask AI ✨
            </Link>
            <Link to="/planner" className="nav-link">Planner</Link>
            <Link to="/progress" className="nav-link">Progress</Link>
            {user.role !== 'admin' && (
              <Link to="/contribute" className="nav-link">Contribute PYQ</Link>
            )}
            {user.role === 'admin' && (
              <Link to="/admin" className="nav-link">Admin Panel</Link>
            )}
            <ProfileMenu />
          </>
        ) : (
          <>
            <Link to="/login" className="nav-link">Login</Link>
            <Link to="/register" className="nav-link">Register</Link>
          </>
        )}
      </div>
    </nav>
  );
}

export default Navbar;
