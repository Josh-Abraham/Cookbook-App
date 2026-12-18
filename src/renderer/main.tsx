import { createRoot } from 'react-dom/client'
import { App } from './App'
import './book/fonts'

const container = document.getElementById('root')
if (container === null) throw new Error('Root element is missing from index.html')
createRoot(container).render(<App />)
