import React from 'react';
import { Outlet } from 'react-router-dom';
import Navbar from '@components/layout/Navbar';
import Footer from '@components/layout/Footer';

const MainLayout: React.FC = () => {
  return (
    <div className="min-h-dvh flex flex-col bg-canvas">
      <Navbar />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
};

export default MainLayout;
