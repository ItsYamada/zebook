export function openApiSpec() {
  const json = { 'application/json': { schema: { type: 'object' } } };
  const bearer = [{ bearerAuth: [] }];
  const route = (summary) => ({ summary, security: bearer, responses: { 200: { description: 'OK', content: json }, 401: { description: 'Authentication required' } } });
  return {
    openapi: '3.0.3',
    info: {
      title: 'ZeBook API',
      version: '1.0.0',
      description: 'Shared REST API for the ZeBook website and Android app. Download limits are 5 for a guest device and 10 for a registered account.',
    },
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    paths: {
      '/api/health': { get: { summary: 'Liveness', responses: { 200: { description: 'OK' } } } },
      '/api/health/db': { get: { summary: 'Database and catalog size', responses: { 200: { description: 'OK' } } } },
      '/api/auth/register': { post: { summary: 'Register', responses: { 201: { description: 'Created' }, 409: { description: 'Email already used' } } } },
      '/api/auth/login': { post: { summary: 'Log in', responses: { 200: { description: 'OK' }, 401: { description: 'Invalid credentials' } } } },
      '/api/auth/guest': { post: { summary: 'Start a guest session', responses: { 201: { description: 'Created' } } } },
      '/api/auth/logout': { post: route('Log out') },
      '/api/auth/me': { get: route('Current user and download allowance'), patch: route('Update display name') },
      '/api/auth/password': { post: route('Change password') },
      '/api/auth/forgot': { post: { summary: 'Request a password reset code', responses: { 200: { description: 'OK' } } } },
      '/api/auth/reset': { post: { summary: 'Reset a password with a code', responses: { 200: { description: 'OK' } } } },
      '/api/books': { get: route('Search by title, author, and category') },
      '/api/books/genres': { get: route('List categories') },
      '/api/books/downloaded': { get: route('List this visitor’s downloads') },
      '/api/books/{id}': { get: route('Book detail, source, and license') },
      '/api/books/{id}/download': { post: route('Record an authorized download') },
      '/api/books/{id}/file': { get: route('Download the public-domain text file') },
      '/api/books/{id}/read': { get: route('Read one page') },
      '/api/books/{id}/progress': { get: route('Saved reading page'), put: route('Save reading page') },
      '/api/library': { get: route('My Library') },
      '/api/library/favorites': { get: route('Favorites') },
      '/api/library/{bookId}': { post: route('Save a book'), delete: route('Remove a saved book') },
      '/api/library/{bookId}/favorite': { put: route('Set or clear a favorite') },
      '/api/assistant/status': { get: route('Assistant availability') },
      '/api/assistant/chat': { post: route('Ask the catalog assistant') },
      '/api/assistant/actions/{id}/confirm': { post: route('Confirm a library change') },
      '/api/assistant/actions/{id}/cancel': { post: route('Cancel a library change') },
      '/api/admin/overview': { get: route('Administrator totals') },
    },
  };
}
