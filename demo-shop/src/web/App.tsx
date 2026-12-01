import { Link, Route, Routes } from 'react-router';
import { Account } from './pages/Account.tsx';
import { Basket } from './pages/Basket.tsx';
import { Checkout } from './pages/Checkout.tsx';
import { Home } from './pages/Home.tsx';
import { Inventory } from './pages/Inventory.tsx';
import { OrderPage } from './pages/OrderPage.tsx';
import { ProductPage } from './pages/ProductPage.tsx';
import { Reports } from './pages/Reports.tsx';
import { NewsletterForm } from './components/NewsletterForm.tsx';

export function App() {
  return (
    <div className="shell">
      <nav className="nav">
        <Link to="/">Fernhill</Link>
        <Link to="/basket">Basket</Link>
        <Link to="/account">Account</Link>
        <Link to="/reports">Reports</Link>
        <Link to="/inventory">Inventory</Link>
      </nav>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/products/:sku" element={<ProductPage />} />
        <Route path="/basket" element={<Basket />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/orders/:id" element={<OrderPage />} />
        <Route path="/account" element={<Account />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/inventory" element={<Inventory />} />
      </Routes>
      <NewsletterForm />
    </div>
  );
}
