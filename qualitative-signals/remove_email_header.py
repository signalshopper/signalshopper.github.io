#!/usr/bin/env python3
import os
import re
import glob

# Directory containing the HTML files
messages_dir = 'messages'

# Get all HTML files in the messages directory
html_files = glob.glob(os.path.join(messages_dir, '*.html'))

# Patterns to match and remove: a "From:" line with any sender's name and address,
# in the three shapes the saved emails use. No sender is named here.
SENDER = r'[^<>&]*'
ADDRESS = r'[^<>&"\s]+@[^<>&"\s]+'
patterns = [
    r'<p><strong>From:</strong>\s*' + SENDER + r'&lt;' + ADDRESS + r'&gt;</p>',
    r'<div\s+style="[^"]*"><b>From:</b>\s*' + SENDER + r'&lt;<a\s+href="mailto:' + ADDRESS + r'">' + ADDRESS + r'</a>&gt;</div>',
    r'<p\s+class="MsoNormal"><b><span[^>]*>From:</span></b><span[^>]*>\s*' + SENDER + r'&lt;<a\s+href="mailto:' + ADDRESS + r'">' + ADDRESS + r'</a>&gt;'
]

# Compile the patterns for better performance
compiled_patterns = [re.compile(pattern, re.IGNORECASE) for pattern in patterns]

# Count of files processed and modified
total_files = 0
modified_files = 0

# Process each HTML file
for html_file in html_files:
    total_files += 1
    
    # Read the file content
    with open(html_file, 'r', encoding='utf-8') as file:
        content = file.read()
    
    # Original content length for comparison
    original_length = len(content)
    
    # Apply all patterns
    modified_content = content
    for pattern in compiled_patterns:
        modified_content = pattern.sub('', modified_content)
    
    # If content was modified, write it back to the file
    if len(modified_content) != original_length:
        with open(html_file, 'w', encoding='utf-8') as file:
            file.write(modified_content)
        modified_files += 1
        print(f"Modified: {html_file}")
    
print(f"\nProcessed {total_files} files, modified {modified_files} files.")
