import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Pedido } from './pages/Pedido'
import '@fontsource-variable/outfit'
import '@fontsource-variable/plus-jakarta-sans'
import './styles.css'

const Admin = lazy(() => import('./pages/Admin'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<div className="cargando">Cargando…</div>}>
        <Routes>
          <Route path="/admin/*" element={<Admin />} />
          <Route path="*" element={<Pedido />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
)
