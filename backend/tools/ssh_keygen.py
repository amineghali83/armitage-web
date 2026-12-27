"""Generate SSH key pair and optionally copy to Kali VM."""
import os
import subprocess
import sys
import json
from typing import Dict, Any, Optional


def generate_ssh_key(key_path: str = None, comment: str = None) -> Dict[str, Any]:
    """Generate a new SSH key pair using ssh-keygen.

    Creates the key pair via the system's ssh-keygen command.
    If ssh-keygen requires interaction, provides fallback instructions.

    Args:
        key_path: Path to save the key (default: ~/.ssh/id_rsa_armitage)
        comment: Comment to add to the key (default: user@hostname)

    Returns:
        Dict with key generation results
    """
    try:
        if key_path is None:
            # Default location in user's SSH directory
            home = os.environ.get("HOME", os.path.expanduser("~"))
            key_path = os.path.join(home, ".ssh", "id_rsa_armitage")

        # Ensure .ssh directory exists
        ssh_dir = os.path.dirname(key_path)
        os.makedirs(ssh_dir, exist_ok=True)
        os.chmod(ssh_dir, 0o700)

        # Generate the key with quiet mode and no passphrase
        # Use echo to pipe the passphrase response to avoid interactive prompt
        cmd = ["ssh-keygen", "-t", "rsa", "-b", "4096", "-f", key_path, "-N", ""]

        try:
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
        except subprocess.TimeoutExpired:
            # If timeout, provide manual instructions
            return _manual_instructions(key_path, comment)

        if result.returncode != 0:
            # Check if it was an interactive prompt issue
            if "enter passphrase" in (result.stderr or "").lower():
                return _manual_instructions(key_path, comment)
            return {
                "success": False,
                "error": result.stderr or "ssh-keygen failed",
                "key_path": key_path
            }

        # Set proper permissions
        subprocess.run(["chmod", "600", key_path], capture_output=True)
        subprocess.run(["chmod", "644", f"{key_path}.pub"], capture_output=True)

        pub_key_path = f"{key_path}.pub"

        # Read the public key
        try:
            with open(pub_key_path, "r") as f:
                pub_key = f.read().strip()
        except FileNotFoundError:
            return _manual_instructions(key_path, comment)

        result_data = {
            "success": True,
            "key_path": key_path,
            "pub_key_path": pub_key_path,
            "public_key": pub_key,
            "message": f"SSH key generated at: {key_path}"
        }

        # Print helpful info
        print(result_data["message"])
        print(f"Public key: {pub_key[:60]}...")
        print(f"\nTo copy to Kali VM, run:")
        print(f"  ssh-copy-id -i {pub_key_path} kali@192.168.1.253")

        return result_data

    except Exception as e:
        return _manual_instructions(key_path, comment)


def _manual_instructions(key_path: str = None, comment: str = None) -> Dict[str, Any]:
    """Provide manual instructions for SSH key generation.

    Args:
        key_path: Path where key should be saved
        comment: Key comment

    Returns:
        Dict with instructions
    """
    if key_path is None:
        home = os.environ.get("HOME", os.path.expanduser("~"))
        key_path = os.path.join(home, ".ssh", "id_rsa_armitage")

    # Create directory and note file
    os.makedirs(os.path.dirname(key_path), exist_ok=True)

    # Determine comment
    if comment is None:
        import socket
        comment = f"armitage-{socket.gethostname()}"

    # Write setup note
    note_path = key_path + ".readme"
    with open(note_path, "w", encoding="utf-8") as f:
        f.write(f"""SSH Key Setup for Armitage Security Tool

==================================================
KEY GENERATION INSTRUCTIONS
==================================================

1. Generate SSH key pair:
   PowerShell:  ssh-keygen -t rsa -b 4096 -f "{key_path}" -N ""
   OR Command Prompt: ssh-keygen -t rsa -b 4096 -f "{key_path}" -N ""

2. This will create:
   - Private key: {key_path}
   - Public key: {key_path}.pub

3. Copy the public key to your Kali VM:
   PowerShell:  ssh-copy-id -i "{key_path}.pub" kali@192.168.1.253
   OR Command Prompt: ssh-copy-id -i "{key_path}.pub" kali@192.168.1.253

4. After copying, verify:
   PowerShell:  ssh kali@192.168.1.253 "echo 'SSH OK'"

5. Update your .env file with SSH settings:
   SSH_HOST=192.168.1.253
   SSH_USER=kali
   SSH_KEY_PATH={key_path}

6. Key comment: {comment}

==================================================
TROUBLESHOOTING
==================================================

If you get "Permission denied (publickey,password)":
- Ensure the key was copied with ssh-copy-id
- Check that Kali has the key in ~/.ssh/authorized_keys
- Try restarting the SSH service on Kali: service sshd restart

If you get "Connection refused":
- Ensure msfrpcd is running on Kali (separate from SSH)
- Check that 192.168.1.253 is reachable from your network

==================================================
Generated on: {0}
==================================================
""".format(
            __import__('datetime').datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            key_path=key_path,
            comment=comment
        ))

    result_data = {
        "success": False,
        "error": "ssh-keygen requires manual interaction",
        "key_path": key_path,
        "note_path": note_path,
        "message": f"See {note_path} for manual key generation steps"
    }

    print(result_data["message"])
    print(f"Note written to: {note_path}")

    return result_data


def copy_key_to_kali(
    key_path: str,
    user: str = "kali",
    host: str = "192.168.1.253"
) -> Dict[str, Any]:
    """Copy the SSH public key to the Kali VM using ssh-copy-id.

    Args:
        key_path: Path to the public key file (.pub)
        user: SSH user on the target machine
        host: Target machine IP/hostname

    Returns:
        Dict with copy results
    """
    try:
        pub_key_path = f"{key_path}.pub"

        if not os.path.exists(pub_key_path):
            return {
                "success": False,
                "error": f"Public key not found: {pub_key_path}"
            }

        cmd = ["ssh-copy-id", "-i", pub_key_path, f"{user}@{host}"]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)

        if result.returncode != 0:
            return {
                "success": False,
                "error": result.stderr or "ssh-copy-id failed"
            }

        return {
            "success": True,
            "message": result.stdout.strip() or "Key copied successfully to Kali VM"
        }

    except subprocess.TimeoutExpired:
        return {"success": False, "error": "ssh-copy-id command timed out"}
    except Exception as e:
        return {"success": False, "error": str(e)}


def get_ssh_config() -> Dict[str, Any]:
    """Get current SSH configuration from environment/vars.

    Returns:
        Dict with SSH config settings
    """
    # Try to read from environment or .env
    config = {
        "ssh_host": os.environ.get("SSH_HOST", ""),
        "ssh_user": os.environ.get("SSH_USER", ""),
        "ssh_key_path": os.environ.get("SSH_KEY_PATH", ""),
        "use_key_auth": os.environ.get("SSH_USE_KEY", "").lower() == "true",
    }

    # Try to load from .env file if python-dotenv available
    try:
        from dotenv import load_dotenv
        load_dotenv()
        config["ssh_host"] = os.environ.get("SSH_HOST", config["ssh_host"])
        config["ssh_user"] = os.environ.get("SSH_USER", config["ssh_user"])
        config["ssh_key_path"] = os.environ.get("SSH_KEY_PATH", config["ssh_key_path"])
        config["use_key_auth"] = os.environ.get("SSH_USE_KEY", config["use_key_auth"]).lower() == "true"
    except ImportError:
        pass

    return config


def save_ssh_config(
    host: str,
    user: str,
    key_path: str,
    use_key: bool = True
) -> Dict[str, Any]:
    """Save SSH configuration to .env file.

    Args:
        host: SSH server hostname/IP
        user: SSH username
        key_path: Path to private key file
        use_key: Whether to use key-based auth

    Returns:
        Dict with save results
    """
    try:
        env_path = "backend/.env"
        env_vars = {}

        # Read existing .env if it exists
        if os.path.exists(env_path):
            with open(env_path, "r") as f:
                for line in f:
                    line = line.strip()
                    if line and not line.startswith("#") and "=" in line:
                        key, val = line.split("=", 1)
                        env_vars[key.strip()] = val.strip()

        # Update SSH settings
        env_vars["SSH_HOST"] = host
        env_vars["SSH_USER"] = user
        env_vars["SSH_KEY_PATH"] = key_path
        env_vars["SSH_USE_KEY"] = "true" if use_key else "false"

        # Write back
        with open(env_path, "w") as f:
            for key, val in env_vars.items():
                f.write(f"{key}={val}\n")

        return {
            "success": True,
            "message": f"SSH config saved to {env_path}"
        }

    except Exception as e:
        return {"success": False, "error": str(e)}


if __name__ == "__main__":
    """CLI entry point."""
    import argparse

    parser = argparse.ArgumentParser(description="SSH Key Generator for Armitage")
    parser.add_argument("--generate", action="store_true", help="Generate new SSH key")
    parser.add_argument("--copy", action="store_true", help="Copy key to Kali VM")
    parser.add_argument("--check", action="store_true", help="Check current SSH config")
    parser.add_argument("--host", default="192.168.1.253", help="Kali VM IP")
    parser.add_argument("--user", default="kali", help="SSH user")
    parser.add_argument("--key", default=None, help="Key path (default: ~/.ssh/id_rsa_armitage)")
    parser.add_argument("--comment", default=None, help="Key comment")

    args = parser.parse_args()

    if args.generate:
        result = generate_ssh_key(key_path=args.key, comment=args.comment)
        if result["success"]:
            # Save config automatically
            save_ssh_config(args.host, args.user, result["key_path"], use_key=True)
            print("\n✅ SSH configuration updated in .env")
        else:
            print(f"\n❌ Error: {result.get('error', 'Unknown error')}")
            print(f"📝 {result.get('message', '')}")
            sys.exit(1)

    elif args.copy:
        if not args.key:
            args.key = os.path.join(
                os.environ.get("HOME", os.path.expanduser("~")),
                ".ssh", "id_rsa_armitage"
            )
        result = copy_key_to_kali(args.key, args.user, args.host)
        if result["success"]:
            print("\n✅ " + result["message"])
        else:
            print(f"\n❌ Error: {result.get('error', 'Unknown error')}")
            sys.exit(1)

    elif args.check:
        config = get_ssh_config()
        print("Current SSH Configuration:")
        print(f"  Host: {config['ssh_host']}")
        print(f"  User: {config['ssh_user']}")
        print(f"  Key Path: {config['ssh_key_path']}")
        print(f"  Use Key Auth: {config['use_key_auth']}")
        if config['ssh_key_path'] and os.path.exists(config['ssh_key_path']):
            print(f"  ✅ Key exists at: {config['ssh_key_path']}")
        else:
            print(f"  ⚠️  No key found at: {config['ssh_key_path']}")

    else:
        parser.print_help()