<?php

namespace App\Actions;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class CreateFirstAdmin
{
    public function handle(string $name, string $email, #[\SensitiveParameter] string $password): User
    {
        $values = ['name' => trim($name), 'email' => Str::lower(trim($email)), 'password' => $password];
        Validator::make($values, [
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email', 'max:254'],
            'password' => \App\Rules\AdminPassword::rules(),
        ])->validate();

        $connection = DB::connection();
        $lock = null;
        // Serialize concurrent initializations across CLI processes on MySQL/MariaDB.
        if (in_array($connection->getDriverName(), ['mysql', 'mariadb'], true)) {
            $lock = 'ea_initial_admin_'.substr(hash('sha256', $connection->getDatabaseName()), 0, 40);
            $acquired = $connection->selectOne('SELECT GET_LOCK(?, 10) AS acquired', [$lock]);
            if ((int) $acquired->acquired !== 1) {
                throw ValidationException::withMessages(['email' => 'Administrator initialization is already running. Retry shortly.']);
            }
        }

        try {
            return $connection->transaction(function () use ($values) {
                if (User::where('role', 'admin')->exists()) {
                    throw ValidationException::withMessages(['email' => 'An administrator already exists. No account was changed.']);
                }
                if (User::where('email', $values['email'])->exists()) {
                    throw ValidationException::withMessages(['email' => 'This email is already in use. No account was changed.']);
                }

                $user = new User($values);
                // role is deliberately not mass assignable.
                $user->role = 'admin';
                $user->save(); // User's native hashed cast uses Laravel's configured hasher.

                return $user;
            });
        } finally {
            if ($lock !== null) {
                $connection->selectOne('SELECT RELEASE_LOCK(?) AS released', [$lock]);
            }
        }
    }
}
