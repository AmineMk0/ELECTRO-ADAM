<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class EnsureSpaSession
{
    public function handle(Request $request, Closure $next)
    {
        // These endpoints accept only stateful SPA sessions, never API tokens.
        abort_unless($request->hasSession() && ! $request->bearerToken(), 401, 'Unauthenticated.');

        return $next($request)->header('Cache-Control', 'no-store, private');
    }
}
