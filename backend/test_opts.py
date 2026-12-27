import sys, os
sys.path.insert(0, '.')
os.chdir('.')
from app.ms_client import msf_client
msf_client.connect()
opts = msf_client.module_options('exploit', 'scanner/ftp/ftp_version')
print('Options count:', len(opts) if opts else 0)
if opts:
    items = list(opts.items())
    print('Sample opts:', items[:3])
msf_client.close()