import { lazy, Suspense } from 'react';
import ManagerApp from './ManagerApp';
import OverlayApp from './OverlayApp';

// Design-system proof sheet. Lazy so it stays out of the app's main chunk —
// it is a development surface, not a window either BrowserWindow opens.
const PrimitivesGallery = lazy(() => import('./design/PrimitivesGallery'));
const OverlayStatesGallery = lazy(() => import('./design/OverlayStatesGallery'));
const ManagerStatesGallery = lazy(() => import('./design/ManagerStatesGallery'));

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  if (view === 'manager') return <ManagerApp />;
  if (view === 'primitives') {
    return (
      <Suspense fallback={null}>
        <PrimitivesGallery />
      </Suspense>
    );
  }
  if (view === 'overlay-states') {
    return (
      <Suspense fallback={null}>
        <OverlayStatesGallery />
      </Suspense>
    );
  }
  if (view === 'manager-states') {
    return (
      <Suspense fallback={null}>
        <ManagerStatesGallery />
      </Suspense>
    );
  }
  if (view === 'overlay' || view == null) return <OverlayApp />;
  if (import.meta.env.DEV) {
    console.warn('[SideFlow] Unknown view param:', view, '— defaulting to overlay');
  }
  return <OverlayApp />;
}
