import React, { useState, useCallback } from 'react';
import { Container, Row, Col, Card, Button } from 'react-bootstrap';
import AuditDashboard from './AuditDashboard.tsx';

function App() {
  const [mode, setMode] = useState('demo'); // 'real' or 'demo'

  const toggleMode = useCallback(() => {
    setMode((prev) => (prev === 'real' ? 'demo' : 'real'));
  }, []);

  return (
    <Container fluid className="app-shell">
      <Row className="workstation-grid">
        <Col md={8} className="workstation-main">
          <AuditDashboard demo={mode === 'demo'} onToggleMode={toggleMode} />
        </Col>
        <Col md={4} className="workstation-sidebar">
          <aside className="sidebar-panel">
            <Card className="sidebar-card">
              <Card.Header>About This Prototype</Card.Header>
              <Card.Body>
                <ul className="info-list">
                  <li>Investigational research prototype for neurosymbolic audit</li>
                  <li>Integrates 3D U-Net segmentation with symbolic reasoning</li>
                  <li>Produces audit conflict score C ∈ [0, 1]</li>
                  <li>Statuses: PASSED / REVIEW / FLAGGED / NO EVIDENCE</li>
                </ul>
                <p className="disclaimer-note">
                  Not clinically validated. Not cleared for clinical readiness.
                </p>
              </Card.Body>
            </Card>

            <Card className="sidebar-card">
              <Card.Header>Execution Mode</Card.Header>
              <Card.Body>
                <p className="sidebar-text">
                  Active mode:{' '}
                  <strong>{mode === 'real' ? 'Real Backend' : 'Demo Mode'}</strong>
                </p>
                <p className="sidebar-subtext">
                  <strong>Real Backend:</strong> Calls FastAPI{' '}
                  <code>POST /api/audit</code> and returns canonical{' '}
                  <code>ReasoningTrace</code> output.
                </p>
                <p className="sidebar-subtext">
                  <strong>Demo Mode:</strong> Runs local simulated predicates with
                  explicit <code>DEMO</code> labeling, independent of the backend.
                </p>
                <Button
                  variant="outline-light"
                  size="sm"
                  onClick={toggleMode}
                  className="w-full mt-2"
                >
                  {mode === 'real' ? 'Switch to Demo Mode' : 'Switch to Real Backend Mode'}
                </Button>
              </Card.Body>
            </Card>
          </aside>
        </Col>
      </Row>
    </Container>
  );
}

export default App;
