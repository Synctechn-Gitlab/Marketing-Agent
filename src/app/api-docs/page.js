'use client';

import dynamic from 'next/dynamic';
import 'swagger-ui-react/swagger-ui.css';
import { useEffect, useState } from 'react';

// Dynamically import Swagger UI to avoid SSR issues
const SwaggerUI = dynamic(() => import('swagger-ui-react'), { ssr: false });

export default function ApiDocs() {
  const [spec, setSpec] = useState(null);

  useEffect(() => {
    fetch('/api/swagger')
      .then((res) => res.json())
      .then((data) => setSpec(data));
  }, []);

  if (!spec) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p className="text-gray-500">Loading API Documentation...</p>
      </div>
    );
  }

  return (
    <div className="bg-white min-h-screen">
      <section className="container mx-auto py-12">
        <SwaggerUI spec={spec} />
      </section>
    </div>
  );
}
