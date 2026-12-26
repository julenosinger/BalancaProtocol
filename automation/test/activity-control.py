"""Supplement to the untouched historical capture. Render a separate control
with precisely the three sections excluded by the Activity specification.
Run in a separate directory, never write to the archive or the raw comparison.
"""
import runpy
from playwright.sync_api import Page

navigate = Page.goto
def open_control(page, *args, **kwargs):
    response = navigate(page, *args, **kwargs)
    page.add_style_tag(content="""
      body:has(#eventsTab[aria-pressed="true"]) :is(#deskStrategy,#marketSummary,#deskOperations) {
        display:none !important
      }
    """)
    return response

Page.goto = open_control
runpy.run_path('automation/test/visual.py', run_name='__main__')
