<?php

namespace App\Console\Commands;

use App\Actions\CreateFirstAdmin;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Validation\ValidationException;

class CreateAdmin extends Command
{
    protected $signature = 'admin:create';

    protected $description = 'Create the first administrator using a hidden password prompt';

    public function handle(CreateFirstAdmin $create): int
    {
        if (User::where('role', 'admin')->exists()) {
            $this->info('An administrator already exists. No account or password was changed.');

            return self::SUCCESS;
        }

        if (! $this->input->isInteractive()) {
            $this->error('Use an interactive terminal, or AdminSeeder with injected environment variables.');

            return self::FAILURE;
        }

        $name = (string) $this->ask('Administrator name');
        $email = (string) $this->ask('Administrator email');
        // No visible fallback is permitted if the terminal cannot hide input.
        $password = (string) $this->secret('Password (12+ characters, upper/lowercase, number, symbol; max 72 UTF-8 bytes)', false);
        $confirmation = (string) $this->secret('Confirm password', false);
        if ($password !== $confirmation) {
            $this->error('Passwords do not match. No account was created.');

            return self::FAILURE;
        }
        try {
            $create->handle($name, $email, $password);
        } catch (ValidationException $error) {
            foreach ($error->errors() as $messages) {
                foreach ($messages as $message) {
                    $this->error($message);
                }
            }

            return self::FAILURE;
        }

        $this->info('Administrator created. No credentials were printed.');

        return self::SUCCESS;
    }
}
