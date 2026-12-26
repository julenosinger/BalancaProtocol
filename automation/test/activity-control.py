"""Supplement to the untouched historical capture. Render a separate control
with the three removed sections hidden and the new protocol history heading.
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
    page.evaluate("""() => {
      document.getElementById('eventsTab').addEventListener('click', () => {
        const title = document.getElementById('activityHeading')
        if (title.textContent !== 'Strategy activity') throw Error('Unexpected historical title')
        title.textContent = 'Protocol activity'
      })
    }""")
    return response

Page.goto = open_control
runpy.run_path('automation/test/visual.py', run_name='__main__')
