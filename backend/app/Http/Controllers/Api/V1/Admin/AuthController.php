<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $credentials = $request->validate([
            'email' => ['required', 'string', 'email', 'max:254'],
            'password' => ['required', 'string', 'max:72', function ($attribute, $value, $fail) {
                if (is_string($value) && strlen($value) > 72) {
                    $fail('Invalid credentials.');
                }
            }],
        ]);

        $authenticated = Auth::guard('web')->attempt([
            'email' => Str::lower(trim($credentials['email'])),
            'password' => $credentials['password'],
            'role' => 'admin',
        ]);

        abort_unless($authenticated, 401, 'Invalid credentials.');
        $request->session()->regenerate();

        return response()->json(['user' => $this->identity(Auth::guard('web')->user())]);
    }

    public function me(Request $request)
    {
        return response()->json(['user' => $this->identity($request->user())]);
    }

    public function logout(Request $request)
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }

    private function identity($user): array
    {
        return ['id' => $user->id, 'name' => $user->name, 'email' => $user->email, 'role' => $user->role, 'is_admin' => $user->role === 'admin'];
    }
}
