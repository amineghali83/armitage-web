from app.msf_client import msf_client, list_modules, get_module_details, get_module_options

msf_client.connect()
print("=== Connected ===")

# Test list modules
mods = list_modules()
print(f"=== Modules: {len(mods)} total ===")
for m in mods[:5]:
    print(m)

# Test details for a known module
print()
print("=== Module Details ===")
details = get_module_details("exploits", "linux/http/fortinet_fortiweb_rce")
print(details["name"], details["type"])
desc = details["description"][:100] if details["description"] else "N/A"
print("Description:", desc)
print("Options count:", len(details["options"]))

# Show first 5 options
for name, opt in list(details["options"].items())[:5]:
    print(f"  {name}: required={opt['required']}, default={opt['default']}")

# Test options directly
print()
print("=== Options ===")
opts = get_module_options("exploits", "linux/http/fortinet_fortiweb_rce")
print(f"{len(opts)} options")
for name, opt in list(opts.items())[:5]:
    print(f"  {name}: {opt}")
