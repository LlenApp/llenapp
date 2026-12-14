import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { DemoPage } from './DemoPage'

export function DemoApp() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/demo" element={<DemoPage />} />
        <Route path="/demo-llenapp" element={<Navigate to="/demo" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
